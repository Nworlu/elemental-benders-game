"use client";

import { useEffect, useState } from "react";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, ROSTER, rosterEntry } from "@/game/match/roster";
import { useMyFighters } from "@/game/custom/customRegistry";
import { FEATURES } from "@/game/features";
import { useAccount } from "@/game/account/account";
import { getNet, hostRoom, joinRoom, leaveRoom, onNetMessage, send, setLocalCharacter, useNet } from "@/game/net/net";
import { ARENAS } from "@/game/world/arenas";
import type { ArenaId } from "@/game/world/arenas";

/**
 * Play online: pick a fighter, then host a room (and share its code) or join
 * one with a friend's code. Once connected, the host picks the arena and starts.
 */
export function OnlineLobby() {
  const { setup, error: matchError } = useMatch();
  const net = useNet();
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const mine = useMyFighters();
  const myPick = setup.p1;
  // Load both fighters while waiting in the lobby, so the match opens sooner.
  const theirPick = net.remoteCharacter;
  useEffect(() => {
    matchActions.warmFighter(myPick);
    if (theirPick) matchActions.warmFighter(theirPick);
  }, [myPick, theirPick]);

  // The guest starts when the host does.
  useEffect(
    () =>
      onNetMessage((m) => {
        if (m.t === "start" && getNet().role === "guest") {
          void matchActions.startOnline("guest", m.arena as ArenaId, m.guestCharacter, m.hostCharacter);
        }
      }),
    [],
  );

  const pick = (id: string) => {
    matchActions.setSetup({ p1: id });
    setLocalCharacter(id);
  };
  const start = () => {
    const theirs = getNet().remoteCharacter;
    if (!theirs) return;
    send({ t: "start", arena: setup.arena, hostCharacter: myPick, guestCharacter: theirs });
    void matchActions.startOnline("host", setup.arena, myPick, theirs);
  };
  const back = () => {
    leaveRoom();
    matchActions.goTitle();
  };
  const busy = net.status === "opening" || net.status === "connecting";
  // Online play needs an account (the room is in the game's database, and only signed-in players may use one).
  const account = useAccount();
  const signedIn = account.status === "signed-in";
  const them = net.remoteCharacter ? rosterEntry(net.remoteCharacter) : undefined;

  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#0b0d12] text-white">
      <div className="mx-auto flex min-h-full max-w-4xl flex-col gap-7 px-6 py-6">
        <header className="flex items-center justify-between">
          <button type="button" data-pad="back" onClick={back} className="text-xs tracking-[0.3em] text-white/55 uppercase hover:text-white">
            ← Back
          </button>
          <h1 className="font-display text-2xl tracking-wide">Play online</h1>
          <span className="w-16" />
        </header>

        <section>
          <h2 className="mb-2 text-xs tracking-[0.3em] text-white/50 uppercase">Your fighter</h2>
          <div className="grid grid-cols-4 gap-3 max-sm:grid-cols-2">
            {[...(FEATURES.customFighters ? mine : []).flatMap((c) => { const r = rosterEntry(c.id); return r ? [r] : []; }), ...ROSTER].map((r) => (
              <button
                key={r.id}
                type="button"
                disabled={!r.ready}
                onClick={() => pick(r.id)}
                className={`relative aspect-[5/4] overflow-hidden rounded-sm border text-left transition ${
                  !r.ready ? "cursor-not-allowed border-white/5 opacity-40 grayscale" : myPick === r.id ? "border-[#4aa3ff]" : "border-white/15 hover:border-white/60"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.portrait} alt={r.name} className="absolute inset-0 h-full w-full object-cover object-top" />
                <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 45%, ${ELEMENT_COLOUR[r.element]}cc 100%)` }} />
                <div className="absolute bottom-2 left-3 font-display text-lg">{r.name}</div>
              </button>
            ))}
          </div>
        </section>

        {!signedIn ? (
          <section className="flex flex-col items-start gap-3 rounded-sm border border-[#e3c27a]/40 bg-[#e3c27a]/5 p-5">
            <h3 className="font-display text-xl">Sign in to play online</h3>
            <p className="max-w-md text-sm leading-relaxed text-white/65">
              {account.status === "off"
                ? "Online play is not switched on in this build yet."
                : "Online matches need an account, for you and your friend. It takes a minute, and it also saves your progress and fighters."}
            </p>
            {account.status !== "off" && (
              <button type="button" onClick={() => matchActions.goAccount()} className="border border-[#e3c27a] bg-[#e3c27a] px-6 py-2.5 font-display tracking-widest text-[#14110a] hover:bg-[#f1d89a]">
                {account.status === "loading" ? "Checking…" : "Sign in or create an account"}
              </button>
            )}
          </section>
        ) : net.status === "idle" || net.status === "error" ? (
          <section className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-3 rounded-sm border border-white/12 p-5">
              <h3 className="font-display text-xl">Host a game</h3>
              <p className="text-xs leading-relaxed text-white/55">Get a room code and send it to your friend.</p>
              <button type="button" onClick={() => void hostRoom(myPick)} className="mt-auto border border-[#e3c27a] bg-[#e3c27a] px-6 py-3 font-display tracking-widest text-[#14110a] hover:bg-[#f1d89a]">
                Host
              </button>
            </div>
            <form
              className="flex flex-col gap-3 rounded-sm border border-white/12 p-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim().length >= 4) void joinRoom(code, myPick);
              }}
            >
              <h3 className="font-display text-xl">Join a game</h3>
              <p className="text-xs leading-relaxed text-white/55">Type the code your friend sent you.</p>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={5}
                placeholder="CODE"
                aria-label="Room code"
                className="border border-white/20 bg-black/40 px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] uppercase outline-none focus:border-[#e3c27a]"
              />
              <button type="submit" disabled={code.trim().length < 4} className="border border-white/40 px-6 py-3 text-xs tracking-[0.25em] uppercase hover:border-white disabled:opacity-40">
                Join
              </button>
            </form>
          </section>
        ) : (
          <section className="flex flex-col items-center gap-4 rounded-sm border border-white/12 p-6 text-center">
            {net.role === "host" && net.code && (
              <>
                <div className="text-xs tracking-[0.3em] text-white/55 uppercase">Room code</div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(net.code ?? "").then(() => setCopied(true));
                  }}
                  className="font-mono text-6xl tracking-[0.3em] text-[#f1d89a] hover:text-white"
                  title="Copy"
                >
                  {net.code}
                </button>
                <div className="text-[11px] text-white/45">{copied ? "Copied." : "Click the code to copy it, then send it to your friend."}</div>
              </>
            )}
            <Status status={net.status} role={net.role} ping={net.ping} />
            {net.status === "connected" && them && (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={them.portrait} alt="" className="h-14 w-14 rounded-sm border-2 object-cover object-top" style={{ borderColor: ELEMENT_COLOUR[them.element] }} />
                <div className="text-left">
                  <div className="text-[10px] tracking-[0.25em] text-[#ff8a80] uppercase">Opponent</div>
                  <div className="font-display text-2xl">{them.name}</div>
                </div>
              </div>
            )}
            {net.status === "connected" && net.role === "host" && (
              <div className="flex w-full flex-col gap-3">
                <h3 className="text-xs tracking-[0.3em] text-white/50 uppercase">Arena</h3>
                <div className="grid grid-cols-4 gap-2 max-md:grid-cols-2">
                  {ARENAS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => matchActions.setSetup({ arena: a.id })}
                      className={`overflow-hidden rounded-sm border text-left ${setup.arena === a.id ? "border-[#e3c27a]" : "border-white/12 hover:border-white/40"}`}
                    >
                      <div className="h-10" style={{ background: `linear-gradient(135deg, ${a.swatch[0]}, ${a.swatch[1]} 60%, ${a.swatch[2]})` }} />
                      <div className="px-2 py-1.5 font-display text-xs">{a.name}</div>
                    </button>
                  ))}
                </div>
                <button type="button" onClick={start} disabled={!them} className="mt-2 border border-[#e3c27a] bg-[#e3c27a] px-10 py-3 font-display text-lg tracking-widest text-[#14110a] hover:bg-[#f1d89a] disabled:opacity-40">
                  Fight
                </button>
              </div>
            )}
            {net.status === "connected" && net.role === "guest" && <p className="text-sm text-white/60">Waiting for the host to pick the arena and start…</p>}
            {busy || net.status === "waiting" ? (
              <button type="button" onClick={() => leaveRoom()} className="text-xs tracking-[0.25em] text-white/50 uppercase hover:text-white">
                Cancel
              </button>
            ) : null}
          </section>
        )}

        {(net.error || matchError) && (
          <p className="rounded-sm border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">{net.error ?? matchError}</p>
        )}

        <p className="mt-auto text-[11px] leading-relaxed text-white/35">
          The two browsers connect directly. A free public server (PeerJS) only introduces them, using the room code. Each player&apos;s
          own game decides the hits they take, so a hit you see may not count if it missed on their screen.
        </p>
      </div>
    </div>
  );
}

function Status({ status, role, ping }: { status: string; role: string | null; ping: number | null }) {
  const text =
    status === "opening" ? "Opening a connection…"
      : status === "waiting" ? "Waiting for your friend to join…"
        : status === "connecting" ? (role === "guest" ? "Joining…" : "Your friend is joining…")
          : status === "connected" ? `Connected${ping !== null ? ` · ${ping} ms` : ""}`
            : "";
  if (!text) return null;
  return (
    <div className="flex items-center gap-2 text-sm text-white/70">
      <span className={`h-2 w-2 rounded-full ${status === "connected" ? "bg-emerald-400" : "animate-pulse bg-amber-300"}`} />
      {text}
    </div>
  );
}
