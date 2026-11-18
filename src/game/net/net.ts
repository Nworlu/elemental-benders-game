// Online play: two players, one hosting.
//
// The host opens a room under a short code; the guest joins with the code.
// Messages go through this game's own server (the relay at /api/relay) when
// both loaded the game from it, which always works; otherwise directly between
// the two browsers (WebRTC), where PeerJS's free public server only introduces
// them (it sees the random room code, nothing else). Some browsers and privacy
// extensions block direct connections, hence the relay first.

import { useSyncExternalStore } from "react";
import type { DataConnection, Peer } from "peerjs";
import { isCustomId, parseCustom } from "../custom/customCharacter";
import { getCustomFighter, registerOpponentFighter } from "../custom/customRegistry";
import { STYLES } from "../data/styles";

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
  /** Round trip time in ms. */
  ping: number | null;
};

/** Messages between the two players. */
export type NetMessage =
  | { t: "hello"; character: string; custom?: unknown }
  | { t: "start"; arena: string; hostCharacter: string; guestCharacter: string }
  | { t: "state"; s: RemoteState }
  | { t: "press"; k: PressKind }
  | { t: "match"; m: MatchSnapshot }
  | { t: "ping"; at: number }
  | { t: "pong"; at: number }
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

let state: NetState = { status: "idle", role: null, code: null, error: null, remoteCharacter: null, ping: null };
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
  return custom ? { t: "hello", character, custom } : { t: "hello", character };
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
  pingTimer = setInterval(() => send({ t: "ping", at: performance.now() }), 2000);
}

function handleData(m: NetMessage): void {
  if (m.t === "ping") { send({ t: "pong", at: m.at }); return; }
  if (m.t === "pong") { set({ ping: Math.round(performance.now() - m.at) }); return; }
  if (m.t === "hello") {
    // A player-made fighter comes with its data: checked like any save before it is used.
    if (isCustomId(m.character)) {
      const r = parseCustom(m.custom, STYLES);
      if (!r.ok || r.value.id !== m.character) return; // a fighter that does not check out is ignored
      registerOpponentFighter(r.value);
    }
    set({ remoteCharacter: m.character });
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
      error: "Could not connect. Your browser or an extension may be blocking direct connections (WebRTC). " +
        "Both players should open the game from the same server: this computer's address on your Wi-Fi, or a shared tunnel link.",
    });
  }, 15000);
}

// --- the relay: through this game's server ----------------------------------------

/** Open the relay stream for a room. Resolves null if this server has no relay (or no such room). */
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
      else if (es.readyState === EventSource.CLOSED && !closed) handleClose();
    };
    es.onmessage = (e) => {
      const m = JSON.parse(e.data) as NetMessage | { t: "__peer" } | { t: "__left" };
      if (m.t === "__peer") handleOpen();
      else if (m.t === "__left") handleClose();
      else handleData(m as NetMessage);
    };
  });
}

// --- direct: PeerJS (WebRTC) ---------------------------------------------------------

async function createPeer(id?: string): Promise<Peer> {
  const { Peer: PeerCtor } = await import("peerjs");
  return new Promise((resolve, reject) => {
    const p = id ? new PeerCtor(id) : new PeerCtor();
    p.on("open", () => resolve(p));
    p.on("error", (e) => reject(e));
  });
}

function attach(c: DataConnection): void {
  transport = { send: (m) => { if (c.open) c.send(m); }, close: () => c.close() };
  c.on("open", handleOpen);
  c.on("data", (raw) => handleData(raw as NetMessage));
  c.on("close", handleClose);
  c.on("error", (e) => set({ status: "error", error: String(e) }));
}

// --- rooms -----------------------------------------------------------------------

/** Open a room and wait for someone to join. Returns the code to share. */
export async function hostRoom(character: string): Promise<void> {
  leaveRoom();
  localCharacter = character;
  set({ status: "opening", role: "host", code: null, error: null, remoteCharacter: null, ping: null });
  const code = makeCode();
  // Through this server if it can (works even where direct connections are blocked)...
  const relay = await openRelay(code, "host");
  if (relay) {
    transport = relay;
    set({ status: "waiting", code });
    return;
  }
  // ...otherwise directly between the two browsers.
  try {
    peer = await createPeer(PREFIX + code);
    set({ status: "waiting", code });
    peer.on("connection", (c) => {
      if (transport) { c.close(); return; } // one opponent at a time
      set({ status: "connecting" });
      armConnectTimeout();
      attach(c);
    });
    peer.on("disconnected", () => peer?.reconnect());
  } catch (e) {
    set({ status: "error", error: friendly(e) });
  }
}

/** Join the room with this code. */
export async function joinRoom(code: string, character: string): Promise<void> {
  leaveRoom();
  localCharacter = character;
  const clean = code.trim().toUpperCase();
  set({ status: "opening", role: "guest", code: clean, error: null, remoteCharacter: null, ping: null });
  armConnectTimeout();
  const relay = await openRelay(clean, "guest");
  if (relay) {
    transport = relay;
    set({ status: "connecting" });
    return; // the server says when both are there
  }
  try {
    peer = await createPeer();
    set({ status: "connecting" });
    const c = peer.connect(PREFIX + clean, { reliable: true });
    attach(c);
    peer.on("error", (e) => set({ status: "error", error: friendly(e) }));
  } catch (e) {
    set({ status: "error", error: friendly(e) });
  }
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
  peer?.destroy();
  peer = null;
  set({ status: "idle", role: null, code: null, error: null, remoteCharacter: null, ping: null });
}

function friendly(e: unknown): string {
  const type = (e as { type?: string })?.type;
  if (type === "peer-unavailable") return "No room with that code. Check the code and that the host is still waiting.";
  if (type === "unavailable-id") return "That room code is taken. Try hosting again.";
  if (type === "network" || type === "server-error" || type === "socket-error") return "Could not reach the connection server. Check your internet connection.";
  if (type === "browser-incompatible") return "This browser cannot play online.";
  return e instanceof Error ? e.message : String(e);
}
