// Online play: two players, one hosting.
//
// The host opens a room under a short code; the guest joins with the code.
// The two browsers connect directly to each other (WebRTC) whenever they can:
// the fastest way there is, nothing in between. PeerJS's free public server
// only introduces them (it sees the random room code, nothing else); STUN
// servers help them find a way through their home routers, and a TURN server
// (if one is set, see /api/ice) relays the connection for networks that block
// direct ones. Where the game runs on one always-on server (the dev server on
// a LAN), its own relay (/api/relay) is the fallback; on Vercel there is none.

import { useSyncExternalStore } from "react";
import type { DataConnection, Peer } from "peerjs";
import { isCustomId, parseCustom } from "../custom/customCharacter";
import { getCustomFighter, registerOpponentFighter } from "../custom/customRegistry";
import { STYLES } from "../data/styles";
import { rosterEntry } from "../match/roster";
import { poseById } from "../progress/poses";
import { getProgress } from "../progress/progressStore";
import { equippedOf } from "../progress/unlocks";

export type NetStatus = "idle" | "opening" | "waiting" | "connecting" | "connected" | "error";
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
  /** How the two are connected: straight to each other, or through this game's server. */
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

const PREFIX = "elemental-benders-";

let state: NetState = { status: "idle", role: null, code: null, error: null, remoteCharacter: null, remoteWear: NO_WEAR, ping: null, link: null };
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

let peer: Peer | null = null;
/** How messages travel: through this game's server (relay) or directly between the browsers (PeerJS). */
type Transport = { send(m: NetMessage): void; close(): void };
let transport: Transport | null = null;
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
  if (state.status === "connected") transport?.send(m);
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

// --- what happens on either transport -----------------------------------------

function handleOpen(): void {
  if (connectTimer) clearTimeout(connectTimer);
  connectTimer = null;
  set({ status: "connected", error: null });
  send(hello(localCharacter));
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = setInterval(() => send({ t: "ping", at: performance.now() }), 1000);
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

function handleClose(): void {
  if (state.status === "connected") set({ status: "error", error: "The other player left." });
  for (const h of handlers) h({ t: "bye" });
}

/** Give up on a connection that never opens, and say why it probably did not. */
function armConnectTimeout(): void {
  if (connectTimer) clearTimeout(connectTimer);
  connectTimer = setTimeout(() => {
    if (state.status === "connected") return;
    set({
      status: "error",
      error: "Could not connect. One of the networks (or a browser extension) blocks direct connections. " +
        "Try another network (a phone hotspot often works), turn off privacy extensions for this site, or set up a TURN server (see docs/ONLINE.md).",
    });
  }, 20000);
}

// --- the relay: through this game's server ----------------------------------------

/**
 * Open the relay stream for a room. Resolves null if this server has no relay
 * (Vercel), or no such room. The relay becomes the link only if no direct
 * connection got there first.
 */
function openRelay(code: string, side: NetRole): Promise<Transport | null> {
  return new Promise((resolve) => {
    if (typeof EventSource === "undefined") { resolve(null); return; }
    const url = `/api/relay/${code}`;
    const es = new EventSource(`${url}?side=${side}`);
    let opened = false;
    let closed = false;
    // Messages go out in order, batched while one request is in flight.
    const queue: NetMessage[] = [];
    let sending = false;
    const flush = async () => {
      if (sending || queue.length === 0 || closed) return;
      sending = true;
      const msgs = queue.splice(0);
      try {
        await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ side, msgs }) });
      } catch {
        // dropped; the next state message replaces it
      }
      sending = false;
      if (queue.length) void flush();
    };
    const t: Transport = {
      send(m) { queue.push(m); void flush(); },
      close() { closed = true; es.close(); },
    };
    const giveUp = setTimeout(() => { if (!opened) { es.close(); resolve(null); } }, 4000);
    es.onopen = () => { opened = true; clearTimeout(giveUp); resolve(t); };
    es.onerror = () => {
      if (!opened) { clearTimeout(giveUp); es.close(); resolve(null); }
      else if (es.readyState === EventSource.CLOSED && !closed && transport === t) handleClose();
    };
    es.onmessage = (e) => {
      const m = JSON.parse(e.data) as NetMessage | { t: "__peer" } | { t: "__left" };
      if (m.t === "__peer") {
        if (transport) { t.close(); return; } // already connected directly
        transport = t;
        set({ link: "relay" });
        peer?.destroy();
        peer = null;
        handleOpen();
      } else if (transport !== t) return;
      else if (m.t === "__left") handleClose();
      else handleData(m as NetMessage);
    };
  });
}

// --- direct: PeerJS (WebRTC) ---------------------------------------------------------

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

async function createPeer(id?: string): Promise<Peer> {
  const [{ Peer: PeerCtor }, ice] = await Promise.all([import("peerjs"), iceServers()]);
  return new Promise((resolve, reject) => {
    const opts = { config: { iceServers: ice } };
    const p = id ? new PeerCtor(id, opts) : new PeerCtor(opts);
    p.on("open", () => resolve(p));
    p.on("error", (e) => reject(e));
  });
}

/** A direct connection that has opened becomes the link (unless the relay already is). */
function takeDirect(c: DataConnection, relay: Transport | null): void {
  if (transport) { c.close(); return; }
  transport = { send: (m) => { if (c.open) c.send(m); }, close: () => c.close() };
  relay?.close();
  set({ link: "direct" });
  c.on("data", (raw) => handleData(raw as NetMessage));
  c.on("close", handleClose);
  c.on("error", (e) => set({ status: "error", error: String(e) }));
  handleOpen();
}

/** Wait for a direct connection to open, or give up after `ms`. */
function opened(c: DataConnection, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (c.open) { resolve(true); return; }
    const timer = setTimeout(() => resolve(false), ms);
    c.on("open", () => { clearTimeout(timer); resolve(true); });
    c.on("error", () => { clearTimeout(timer); resolve(false); });
  });
}

// --- rooms -----------------------------------------------------------------------

/** Open a room and wait for someone to join. Returns the code to share. */
export async function hostRoom(character: string): Promise<void> {
  leaveRoom();
  localCharacter = character;
  set({ status: "opening", role: "host", code: null, error: null, remoteCharacter: null, remoteWear: NO_WEAR, ping: null, link: null });
  const code = makeCode();
  // Open the room both ways at once: directly (the fast way), and on this game's server where it has a relay.
  const [direct, relay] = await Promise.all([
    createPeer(PREFIX + code).then((p) => ({ ok: true as const, p }), (e: unknown) => ({ ok: false as const, e })),
    openRelay(code, "host"),
  ]);
  if (!direct.ok && !relay) {
    set({ status: "error", error: friendly(direct.e) });
    return;
  }
  hostRelay = relay;
  if (direct.ok) {
    peer = direct.p;
    peer.on("connection", (c) => {
      if (transport) { c.close(); return; } // one opponent at a time
      set({ status: "connecting" });
      armConnectTimeout();
      void opened(c, 15000).then((ok) => { if (ok) takeDirect(c, hostRelay); });
    });
    peer.on("disconnected", () => { if (!transport) peer?.reconnect(); });
  }
  set({ status: "waiting", code });
}
let hostRelay: Transport | null = null;

/** Join the room with this code: directly if the two can reach each other, else through the relay. */
export async function joinRoom(code: string, character: string): Promise<void> {
  leaveRoom();
  localCharacter = character;
  const clean = code.trim().toUpperCase();
  set({ status: "opening", role: "guest", code: clean, error: null, remoteCharacter: null, remoteWear: NO_WEAR, ping: null, link: null });
  armConnectTimeout();
  let directError: unknown = null;
  try {
    const p = await createPeer();
    peer = p;
    set({ status: "connecting" });
    const c = p.connect(PREFIX + clean, { reliable: true });
    const failed = new Promise<false>((resolve) => p.on("error", (e) => { directError = e; resolve(false); }));
    if (await Promise.race([opened(c, 9000), failed])) {
      takeDirect(c, null);
      return;
    }
    c.close();
  } catch (e) {
    directError = e;
  }
  if (state.status === "idle") return; // left meanwhile
  // No direct way through: the relay, where this game's server has one.
  peer?.destroy();
  peer = null;
  const relay = await openRelay(clean, "guest");
  if (relay) {
    set({ status: "connecting" }); // the relay says when both are there
    return;
  }
  if (connectTimer) clearTimeout(connectTimer);
  set({ status: "error", error: directError ? friendly(directError) : "Could not connect to that room." });
}

/** Tell the other player this side's character (it can change in the lobby). */
export function setLocalCharacter(character: string): void {
  localCharacter = character;
  send(hello(character));
}

export function leaveRoom(): void {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
  if (connectTimer) clearTimeout(connectTimer);
  connectTimer = null;
  if (state.status === "connected") transport?.send({ t: "bye" });
  transport?.close();
  transport = null;
  hostRelay?.close();
  hostRelay = null;
  peer?.destroy();
  peer = null;
  set({ status: "idle", role: null, code: null, error: null, remoteCharacter: null, remoteWear: NO_WEAR, ping: null, link: null });
}

function friendly(e: unknown): string {
  const type = (e as { type?: string })?.type;
  if (type === "peer-unavailable") return "No room with that code. Check the code and that the host is still waiting.";
  if (type === "unavailable-id") return "That room code is taken. Try hosting again.";
  if (type === "network" || type === "server-error" || type === "socket-error") return "Could not reach the connection server. Check your internet connection.";
  if (type === "browser-incompatible") return "This browser cannot play online.";
  return e instanceof Error ? e.message : String(e);
}
