// Online play: two players, one hosting, both signed in.
//
// The host opens a room under a short code; the guest joins with the code. The
// two browsers then connect straight to each other (WebRTC): nothing in between,
// the fastest way there is. To find each other they swap their connection
// details through a room in the game's own database (Firestore rooms/<code>,
// see firestore.rules: only the host and the guest who claimed it can use it,
// and rooms are deleted when they run out). STUN servers help the browsers
// through their home routers; where a network blocks a direct connection, the
// TURN server (if one is set, see /api/ice) relays it.
//
// Two channels: one reliable and in order for the game's events (hello, start,
// presses, the match), and one that never waits for a lost packet for the 30
// position updates a second (a late one is simply dropped: a newer one is
// already on its way). If the connection drops mid-match, the host restarts it
// (an ICE restart, through the room) and the match waits up to RECONNECT_MS.

import { useSyncExternalStore } from "react";
import { Timestamp, addDoc, collection, deleteDoc, doc, onSnapshot, runTransaction, updateDoc } from "firebase/firestore";
import type { DocumentReference, Firestore, Unsubscribe } from "firebase/firestore";
import { getAccount } from "../account/account";
import { firebase } from "../account/firebase";
import { isCustomId, parseCustom } from "../custom/customCharacter";
import { getCustomFighter, registerOpponentFighter } from "../custom/customRegistry";
import { STYLES } from "../data/styles";
import { rosterEntry } from "../match/roster";
import { poseById } from "../progress/poses";
import { getProgress } from "../progress/progressStore";
import { equippedOf } from "../progress/unlocks";

export type NetStatus = "idle" | "opening" | "waiting" | "connecting" | "connected" | "reconnecting" | "error";
export type NetRole = "host" | "guest";

export type NetState = {
  status: NetStatus;
  role: NetRole | null;
  /** The room code (the host's). */
  code: string | null;
  error: string | null;
  /** The other player's chosen character, once they have said hello. */
  remoteCharacter: string | null;
  /** What the other player's fighter wears: its title (as shown) and its victory pose. */
  remoteWear: Wear;
  /** Round trip time in ms. */
  ping: number | null;
  /** How the two are connected: straight to each other, or relayed by the TURN server. */
  link: "direct" | "relay" | null;
};

/** A fighter's title (as shown, or null) and victory pose (an id), from its player's progress. */
export type Wear = { title: string | null; pose: string };
const NO_WEAR: Wear = { title: null, pose: "stance" };

/** Messages between the two players. */
export type NetMessage =
  | { t: "hello"; character: string; custom?: unknown; wear?: unknown }
  | { t: "start"; arena: string; hostCharacter: string; guestCharacter: string }
  | { t: "state"; s: RemoteState }
  | { t: "press"; k: PressKind }
  | { t: "match"; m: MatchSnapshot }
  | { t: "ping"; at: number }
  | { t: "pong"; at: number }
  /** This side has loaded the arena and both fighters: the round can begin. */
  | { t: "ready" }
  | { t: "bye" };

export type PressKind = "attack" | "heavy" | "bolt" | "special" | "ult" | "dash" | "jump" | "parry" | `tap:${string}`;

/** One player's fighter, as they send it 20 times a second. */
export type RemoteState = {
  p: [number, number, number];
  v: [number, number, number];
  keys: string[];
  yaw: number;
  pitch: number;
  attackHeld: boolean;
  heavyHeld: boolean;
  hp: number;
  hpMax: number;
  down: boolean;
  special: number;
};

/** The match as the host runs it. Wins are host/guest. */
export type MatchSnapshot = {
  phase: "intro" | "fight" | "ko" | "over";
  round: number;
  wins: { host: number; guest: number };
  timeLeft: number;
  /** Who won the round or match just decided: host, guest, or none. */
  winner: "host" | "guest" | "none" | null;
  text: string | null;
};

/** How long a room lives (Firestore deletes it after; see firestore.indexes.json). */
const ROOM_TTL_MS = 3 * 60 * 60 * 1000;
/** How long a dropped connection is tried again before the match is given up. */
const RECONNECT_MS = 20000;
/** How long joining may take before it is called off. */
const CONNECT_TIMEOUT_MS = 25000;

const IDLE: NetState = { status: "idle", role: null, code: null, error: null, remoteCharacter: null, remoteWear: NO_WEAR, ping: null, link: null };
let state: NetState = IDLE;
const listeners = new Set<() => void>();
function set(patch: Partial<NetState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
export function getNet(): NetState {
  return state;
}
export function useNet(): NetState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    getNet,
    getNet,
  );
}

/** Everything one room needs, torn down together by leaveRoom. */
type Session = {
  role: NetRole;
  code: string;
  uid: string;
  room: DocumentReference;
  pc: RTCPeerConnection | null;
  game: RTCDataChannel | null;
  fast: RTCDataChannel | null;
  /** The offer this side is on (it goes up with each restart); candidates of other offers are ignored. */
  seq: number;
  unsubs: Unsubscribe[];
  /** Candidates for the offer this side is on that arrived before its remote description, held until it is set. */
  pending: RTCIceCandidateInit[];
  /** Candidates for an offer this side has not caught up with yet, by offer. */
  future: Map<number, RTCIceCandidateInit[]>;
  dropTimer: ReturnType<typeof setTimeout> | null;
  giveUpTimer: ReturnType<typeof setTimeout> | null;
  /** The newest position update sent and received (late ones are dropped). */
  outQ: number;
  inQ: number;
};
let session: Session | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let connectTimer: ReturnType<typeof setTimeout> | null = null;
const handlers = new Set<(m: NetMessage) => void>();
let localCharacter = "kael";

export function onNetMessage(fn: (m: NetMessage) => void): () => void {
  handlers.add(fn);
  return () => {
    handlers.delete(fn);
  };
}

export function send(m: NetMessage): void {
  if (state.status !== "connected" || !session) return;
  const s = session;
  if (m.t === "state" && s.fast?.readyState === "open") {
    s.fast.send(JSON.stringify({ ...m, q: ++s.outQ }));
    return;
  }
  if (s.game?.readyState === "open") s.game.send(JSON.stringify(m));
}

export function isOnline(): boolean {
  return state.status === "connected";
}

/** This side's hello: its character, and the fighter's data if the player made it. */
function hello(character: string): NetMessage {
  const custom = isCustomId(character) ? getCustomFighter(character) : undefined;
  const element = rosterEntry(character)?.element;
  const wear: Wear = element ? equippedOf(getProgress().progress, character, element) : NO_WEAR;
  return custom ? { t: "hello", character, custom, wear } : { t: "hello", character, wear };
}

/** The other side's title and pose, checked: a title is short plain text, a pose one the game has. */
function readWear(raw: unknown): Wear {
  const w = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const title = typeof w.title === "string" && /^[\p{L}\p{N} '’-]{1,24}$/u.test(w.title) ? w.title : null;
  const pose = typeof w.pose === "string" && poseById(w.pose).id === w.pose ? w.pose : "stance";
  return { title, pose };
}

/** A short code that is easy to read out: no 0/O or 1/I. */
function makeCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

// --- messages ------------------------------------------------------------------------

function handleOpen(): void {
  if (connectTimer) clearTimeout(connectTimer);
  connectTimer = null;
  set({ status: "connected", error: null });
  send(hello(localCharacter));
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = setInterval(() => send({ t: "ping", at: performance.now() }), 1000);
  void detectLink();
}

function handleData(m: NetMessage): void {
  if (m.t === "ping") { send({ t: "pong", at: m.at }); return; }
  if (m.t === "pong") {
    const rtt = performance.now() - m.at;
    set({ ping: Math.round(state.ping === null ? rtt : state.ping * 0.7 + rtt * 0.3) }); // smoothed
    return;
  }
  if (m.t === "hello") {
    // A player-made fighter comes with its data: checked like any save before it is used.
    if (isCustomId(m.character)) {
      const r = parseCustom(m.custom, STYLES);
      if (!r.ok || r.value.id !== m.character) return; // a fighter that does not check out is ignored
      registerOpponentFighter(r.value);
    }
    set({ remoteCharacter: m.character, remoteWear: readWear(m.wear) });
  }
  for (const h of handlers) h(m);
}

/** The other player has gone (or the connection could not be brought back). */
function handleClose(reason = "The other player left."): void {
  const was = state.status;
  teardown();
  if (was === "connected" || was === "reconnecting") set({ status: "error", error: reason });
  for (const h of handlers) h({ t: "bye" });
}

/** Give up on a connection that never opens, and say why it probably did not. */
function armConnectTimeout(): void {
  if (connectTimer) clearTimeout(connectTimer);
  connectTimer = setTimeout(() => {
    if (state.status === "connected") return;
    teardown();
    set({
      status: "error",
      error: "Could not connect. One of the networks (or a browser extension) blocks direct connections. " +
        "Try another network (a phone hotspot often works), or turn off privacy extensions for this site.",
    });
  }, CONNECT_TIMEOUT_MS);
}

// --- the connection ----------------------------------------------------------------

let iceCache: RTCIceServer[] | null = null;
/** STUN (and TURN, if set) servers from this game's server, or public STUN if it cannot say. */
async function iceServers(): Promise<RTCIceServer[]> {
  if (iceCache) return iceCache;
  try {
    const r = await fetch("/api/ice", { cache: "no-store" });
    if (r.ok) iceCache = ((await r.json()) as { iceServers: RTCIceServer[] }).iceServers;
  } catch {
    // fall through to public STUN
  }
  return (iceCache ??= [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }]);
}

/** Where each side's connection candidates go in the room (its own list; the other side reads it). */
const ICE_LIST: Record<NetRole, string> = { host: "hostIce", guest: "guestIce" };
const expires = () => Timestamp.fromMillis(Date.now() + ROOM_TTL_MS);

function wireChannel(s: Session, ch: RTCDataChannel): void {
  if (ch.label === "fast") {
    s.fast = ch;
    ch.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as NetMessage & { q?: number };
      if ((m.q ?? 0) <= s.inQ) return; // older than one already applied
      s.inQ = m.q ?? s.inQ;
      handleData(m);
    };
    return;
  }
  s.game = ch;
  ch.onopen = () => { if (session === s && state.status !== "connected") handleOpen(); };
  ch.onmessage = (e) => { if (session === s) handleData(JSON.parse(e.data as string) as NetMessage); };
  ch.onclose = () => { if (session === s && (state.status === "connected" || state.status === "reconnecting")) handleClose(); };
}

async function makePeer(s: Session): Promise<RTCPeerConnection> {
  const pc = new RTCPeerConnection({ iceServers: await iceServers() });
  s.pc = pc;
  pc.onicecandidate = (e) => {
    if (!e.candidate || session !== s) return;
    void addDoc(collection(s.room, ICE_LIST[s.role]), { seq: s.seq, c: JSON.stringify(e.candidate.toJSON()), expiresAt: expires() }).catch(() => undefined);
  };
  pc.ondatachannel = (e) => wireChannel(s, e.channel);
  pc.onconnectionstatechange = () => onConnectionState(s);
  // The other side's candidates, as they come: for the offer this side is on, used (or held until its
  // remote description is set); for a newer offer, kept until this side catches up; older ones dropped.
  const other: NetRole = s.role === "host" ? "guest" : "host";
  s.unsubs.push(onSnapshot(collection(s.room, ICE_LIST[other]), (snap) => {
    for (const ch of snap.docChanges()) {
      if (ch.type !== "added") continue;
      const d = ch.doc.data() as { seq: number; c: string };
      const cand = JSON.parse(d.c) as RTCIceCandidateInit;
      if (d.seq > s.seq) s.future.set(d.seq, [...(s.future.get(d.seq) ?? []), cand]);
      else if (d.seq === s.seq) {
        if (pc.remoteDescription) void pc.addIceCandidate(cand).catch(() => undefined);
        else s.pending.push(cand);
      }
    }
  }, () => undefined));
  return pc;
}

/** This side moves on to offer `seq`: what it held for that offer becomes pending. */
function moveTo(s: Session, seq: number): void {
  s.seq = seq;
  s.pending = s.future.get(seq) ?? [];
  for (const k of [...s.future.keys()]) if (k <= seq) s.future.delete(k);
}

async function flushPending(s: Session): Promise<void> {
  const list = s.pending.splice(0);
  for (const c of list) await s.pc?.addIceCandidate(c).catch(() => undefined);
}

/** The host offers (again after a drop, as an ICE restart). */
async function offer(s: Session, restart = false): Promise<void> {
  const pc = s.pc;
  if (!pc) return;
  moveTo(s, s.seq + 1);
  const o = await pc.createOffer(restart ? { iceRestart: true } : undefined);
  await pc.setLocalDescription(o);
  await updateDoc(s.room, { offer: { type: o.type, sdp: o.sdp }, offerSeq: s.seq });
}

/** A dropped connection: wait a moment (it often comes back by itself), then restart it; give up after RECONNECT_MS. */
function onConnectionState(s: Session): void {
  const pc = s.pc;
  if (!pc || session !== s) return;
  const cs = pc.connectionState;
  if (cs === "connected") {
    if (s.dropTimer) clearTimeout(s.dropTimer);
    if (s.giveUpTimer) clearTimeout(s.giveUpTimer);
    s.dropTimer = s.giveUpTimer = null;
    if (state.status === "reconnecting") { set({ status: "connected", error: null }); void detectLink(); }
    return;
  }
  if ((cs === "disconnected" || cs === "failed") && (state.status === "connected" || state.status === "reconnecting")) {
    if (state.status !== "reconnecting") set({ status: "reconnecting" });
    if (!s.giveUpTimer) s.giveUpTimer = setTimeout(() => { if (session === s) handleClose("The connection to the other player was lost."); }, RECONNECT_MS);
    if (s.role === "host" && !s.dropTimer) {
      s.dropTimer = setTimeout(() => {
        s.dropTimer = null;
        if (session === s && s.pc && s.pc.connectionState !== "connected") void offer(s, true).catch(() => undefined);
      }, cs === "failed" ? 0 : 2500);
    }
  }
}

/** Whether the link is direct or through the TURN server (the HUD says which). */
async function detectLink(): Promise<void> {
  const pc = session?.pc;
  if (!pc) return;
  try {
    const stats = [...(await pc.getStats()).values()] as Array<Record<string, unknown>>;
    const pair = stats.find((x) => x.type === "candidate-pair" && x.nominated && x.state === "succeeded");
    const local = pair && stats.find((x) => x.id === pair.localCandidateId);
    set({ link: local?.candidateType === "relay" ? "relay" : "direct" });
  } catch {
    set({ link: "direct" });
  }
}

// --- rooms -----------------------------------------------------------------------

type RoomDoc = {
  host: string;
  guest: string | null;
  offer: RTCSessionDescriptionInit | null;
  offerSeq: number;
  answer: RTCSessionDescriptionInit | null;
  answerSeq: number;
  createdAt: number;
  expiresAt: Timestamp;
};

/** Online needs the game's database and a signed-in player. */
function ready(): { db: Firestore; uid: string } | string {
  const fb = firebase();
  if (!fb) return "Online play is not switched on in this build.";
  const uid = getAccount().player?.uid;
  if (!uid) return "Sign in to play online.";
  return { db: fb.db, uid };
}

function newSession(role: NetRole, code: string, uid: string, room: DocumentReference): Session {
  return { role, code, uid, room, pc: null, game: null, fast: null, seq: 0, unsubs: [], pending: [], future: new Map(), dropTimer: null, giveUpTimer: null, outQ: 0, inQ: 0 };
}

/** Open a room and wait for someone to join. */
export async function hostRoom(character: string): Promise<void> {
  leaveRoom();
  localCharacter = character;
  const r = ready();
  if (typeof r === "string") { set({ ...IDLE, status: "error", error: r }); return; }
  set({ ...IDLE, status: "opening", role: "host" });
  // A free code: a room is only made where none is (an old one past its time counts as free).
  let room: DocumentReference | null = null;
  let code = "";
  for (let attempt = 0; attempt < 6 && !room; attempt++) {
    code = makeCode();
    const ref = doc(r.db, "rooms", code);
    try {
      const made = await runTransaction(r.db, async (tx) => {
        const cur = await tx.get(ref);
        const old = cur.exists() ? (cur.data() as RoomDoc) : null;
        if (old && old.expiresAt.toMillis() > Date.now()) return false;
        if (old) return false; // (an expired room is cleared by Firestore soon; take another code)
        const fresh: RoomDoc = { host: r.uid, guest: null, offer: null, offerSeq: 0, answer: null, answerSeq: 0, createdAt: Date.now(), expiresAt: expires() };
        tx.set(ref, fresh);
        return true;
      });
      if (made) room = ref;
    } catch (e) {
      set({ status: "error", error: friendly(e) });
      return;
    }
  }
  if (!room) { set({ status: "error", error: "Could not open a room just now. Try again." }); return; }
  const s = newSession("host", code, r.uid, room);
  session = s;
  set({ status: "waiting", code });
  // When a guest claims the room: set up the connection and offer. Then wait for the answer to each offer.
  s.unsubs.push(onSnapshot(room, (snap) => {
    if (session !== s) return;
    if (!snap.exists()) { if (state.status !== "idle") handleClose("The room was closed."); return; }
    const d = snap.data() as RoomDoc;
    if (d.guest && !s.pc) {
      set({ status: "connecting" });
      armConnectTimeout();
      void (async () => {
        const pc = await makePeer(s);
        wireChannel(s, pc.createDataChannel("game", { ordered: true }));
        wireChannel(s, pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 }));
        await offer(s);
      })().catch((e: unknown) => set({ status: "error", error: friendly(e) }));
    }
    const pc = s.pc;
    if (pc && d.answer && d.answerSeq === s.seq && pc.signalingState === "have-local-offer") {
      void pc.setRemoteDescription(d.answer).then(() => flushPending(s)).catch(() => undefined);
    }
  }, (e) => set({ status: "error", error: friendly(e) })));
}

/** Join the room with this code. */
export async function joinRoom(code: string, character: string): Promise<void> {
  leaveRoom();
  localCharacter = character;
  const clean = code.trim().toUpperCase();
  const r = ready();
  if (typeof r === "string") { set({ ...IDLE, status: "error", error: r }); return; }
  set({ ...IDLE, status: "opening", role: "guest", code: clean });
  if (!/^[A-HJ-NP-Z2-9]{5}$/.test(clean)) { set({ status: "error", error: "Room codes are five letters and numbers. Check the code." }); return; }
  const ref = doc(r.db, "rooms", clean);
  try {
    const claimed = await runTransaction(r.db, async (tx) => {
      const cur = await tx.get(ref);
      if (!cur.exists()) return "No room with that code. Check the code and that the host is still waiting.";
      const d = cur.data() as RoomDoc;
      if (d.expiresAt.toMillis() < Date.now()) return "That room has closed. Ask your friend to host again.";
      if (d.host === r.uid) return "That is your own room. Join it from another account.";
      if (d.guest && d.guest !== r.uid) return "That room already has two players.";
      if (!d.guest) tx.update(ref, { guest: r.uid });
      return null;
    });
    if (claimed) { set({ status: "error", error: claimed }); return; }
  } catch (e) {
    set({ status: "error", error: friendly(e) });
    return;
  }
  const s = newSession("guest", clean, r.uid, ref);
  session = s;
  set({ status: "connecting" });
  armConnectTimeout();
  const pc = await makePeer(s);
  // Answer each offer the host makes (the first, and any restart after a drop).
  s.unsubs.push(onSnapshot(ref, (snap) => {
    if (session !== s) return;
    if (!snap.exists()) { if (state.status !== "idle") handleClose("The host closed the room."); return; }
    const d = snap.data() as RoomDoc;
    if (!d.offer || d.offerSeq <= s.seq) return;
    moveTo(s, d.offerSeq);
    void (async () => {
      await pc.setRemoteDescription(d.offer!);
      await flushPending(s);
      const a = await pc.createAnswer();
      await pc.setLocalDescription(a);
      await updateDoc(ref, { answer: { type: a.type, sdp: a.sdp }, answerSeq: s.seq });
    })().catch((e: unknown) => set({ status: "error", error: friendly(e) }));
  }, (e) => set({ status: "error", error: friendly(e) })));
}

/** Tell the other player this side's character (it can change in the lobby). */
export function setLocalCharacter(character: string): void {
  localCharacter = character;
  send(hello(character));
}

/** Close the connection and the listeners (the room itself stays for leaveRoom to delete). */
function teardown(): void {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
  if (connectTimer) clearTimeout(connectTimer);
  connectTimer = null;
  const s = session;
  session = null;
  if (!s) return;
  for (const u of s.unsubs) u();
  if (s.dropTimer) clearTimeout(s.dropTimer);
  if (s.giveUpTimer) clearTimeout(s.giveUpTimer);
  s.game?.close();
  s.fast?.close();
  s.pc?.close();
  // The host's room goes with it (the guest's leaving is seen by the host through the connection).
  if (s.role === "host") void deleteDoc(s.room).catch(() => undefined);
}

export function leaveRoom(): void {
  if (state.status === "connected" && session?.game?.readyState === "open") session.game.send(JSON.stringify({ t: "bye" }));
  teardown();
  set(IDLE);
}

function friendly(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  if (code === "permission-denied") return "The game's server refused that. Sign in again and retry.";
  if (code === "unavailable" || code === "deadline-exceeded") return "Could not reach the game's server. Check your internet connection.";
  if (typeof RTCPeerConnection === "undefined") return "This browser cannot play online.";
  return e instanceof Error ? e.message : String(e);
}
