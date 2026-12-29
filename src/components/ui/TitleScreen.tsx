"use client";

import { useState, useSyncExternalStore } from "react";
import { useAccount } from "@/game/account/account";
import { useMyFighters } from "@/game/custom/customRegistry";
import { FEATURES } from "@/game/features";
import { matchActions } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, MASTERS } from "@/game/match/roster";
import { Controls } from "./Controls";
import { playerLevel } from "@/game/progress/progress";
import { useProgress } from "@/game/progress/progressStore";
import { tutorialSeen } from "@/game/tutorial/tutorial";
import { setVolumes, useVolumes } from "@/game/audio/audio";

const noSubscribe = () => () => {};

/** The first screen: the four fighters, the title, and where to go. */
export function TitleScreen() {
  const [showControls, setShowControls] = useState(false);
  const account = useAccount();
  const mine = useMyFighters();
  const { progress } = useProgress();
  // The tutorial is offered first until it has been played once (it is remembered in this browser; false on the server).
  const newPlayer = useSyncExternalStore(noSubscribe, () => !tutorialSeen(), () => false);
  const volumes = useVolumes();
  const muted = volumes.sfx === 0 && volumes.music === 0;
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#0b0d12] text-white">
      {/* The four benders, side by side, each washed in their element's colour. */}
      <div className="absolute inset-y-0 right-0 flex w-[62%] max-md:w-full max-md:opacity-40">
        {MASTERS.map((r, i) => (
          <div key={r.id} className="relative h-full flex-1 overflow-hidden" style={{ animationDelay: `${i * 90}ms` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.portrait} alt="" className="drift absolute inset-0 h-full w-full object-cover object-top" style={{ animationDelay: `${-i * 4}s` }} />
            <div className="absolute inset-0 mix-blend-multiply" style={{ background: `linear-gradient(180deg, transparent 30%, ${ELEMENT_COLOUR[r.element]} 140%)` }} />
            <div className="absolute inset-x-0 bottom-6 text-center font-display text-sm tracking-[0.35em] text-white/80 uppercase">{r.element}</div>
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,#0b0d12_0%,#0b0d12_34%,rgba(11,13,18,0.55)_46%,rgba(11,13,18,0.05)_62%,rgba(11,13,18,0.3)_100%)] max-md:bg-[#0b0d12]/70" />

      {/* Top right: sound on or off (the pause menu has the volumes), and who is playing. */}
      <div className="absolute top-5 right-6 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setVolumes(muted ? { sfx: 0.8, music: 0.45 } : { sfx: 0, music: 0 })}
          aria-label={muted ? "Turn sound on" : "Turn sound off"}
          className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/40 text-white/75 backdrop-blur transition hover:border-white/50 hover:text-white"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 9v6h4l5 4V5L8 9z" />
            {muted ? <path d="M17 9l4 6M21 9l-4 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
          </svg>
        </button>
        {account.status !== "off" && (
          <button
            type="button"
            onClick={() => matchActions.goAccount()}
            className="flex items-center gap-2 rounded-full border border-white/15 bg-black/40 px-4 py-2 text-xs tracking-[0.15em] text-white/80 backdrop-blur transition hover:border-white/50 hover:text-white"
          >
            <span className={`h-2 w-2 rounded-full ${account.status === "signed-in" ? "bg-emerald-400" : "bg-white/30"}`} />
            {account.status === "signed-in" ? account.player?.name : "Sign in"}
          </button>
        )}
      </div>

      <div className="relative flex h-full max-w-xl flex-col justify-center gap-10 px-[7vw] max-md:px-6">
        <div className="fade-up">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/mark.svg" alt="" className="mb-5 h-16 w-16" />
          <p className="text-xs tracking-[0.4em] text-[#e3c27a] uppercase">Fire · Water · Earth · Air</p>
          <h1 className="mt-4 font-display text-6xl leading-[0.95] font-bold tracking-wide max-md:text-5xl">
            Elemental
            <br />
            Benders
          </h1>
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/65">
            Four martial arts, four elements. Draw water from the pools, tear stone out of the ground, throw fire, and fight.
          </p>
        </div>

        <nav className="fade-up flex flex-col items-start gap-2" style={{ animationDelay: "120ms" }}>
          {newPlayer && <MenuButton primary onClick={() => void matchActions.startTutorial()} label="Tutorial" hint="New here? Learn to fight in two minutes" />}
          <MenuButton primary={!newPlayer} onClick={() => matchActions.goSelect("versus")} label="Versus CPU" hint="Pick fighters, a difficulty and an arena" />
          <MenuButton onClick={() => matchActions.goStory()} label="Story" hint="Chapter 1: The Four Schools" />
          <MenuButton onClick={() => matchActions.goOnline()} label="Play Online" hint="Fight a friend with a room code" />
          <MenuButton onClick={() => matchActions.goSelect("training")} label="Training" hint="Practise your moves on straw dummies" />
          {FEATURES.customFighters && <MenuButton onClick={() => matchActions.goCreator()} label="Create Fighter" hint={mine.length ? `Make another (you have ${mine.length})` : "Your own bender: look, element, combos"} />}
          <MenuButton onClick={() => matchActions.goProgress()} label="Progress" hint={`Level ${playerLevel(progress).level} · mastery, titles, challenges`} />
          {!newPlayer && <MenuButton onClick={() => void matchActions.startTutorial()} label="Tutorial" hint="Move, combos, guard, parry, specials" />}
          <MenuButton onClick={() => setShowControls((v) => !v)} label={showControls ? "Hide controls" : "Controls"} hint="Keyboard, mouse and controller" />
        </nav>

        {showControls && (
          <div className="fade-up max-w-md rounded-sm border border-white/10 bg-black/40 p-5 backdrop-blur">
            <Controls />
          </div>
        )}
      </div>
    </div>
  );
}

function MenuButton({ label, hint, onClick, primary }: { label: string; hint: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      data-pad={primary ? "default" : undefined}
      onClick={onClick}
      className={`group flex w-96 items-baseline justify-between gap-4 border-l-2 px-5 py-3 text-left transition-colors max-md:w-full ${
        primary ? "border-[#e3c27a] bg-[#e3c27a]/10 hover:bg-[#e3c27a]/20" : "border-white/15 hover:border-white/60 hover:bg-white/5"
      }`}
    >
      <span className={`font-display text-xl tracking-wide whitespace-nowrap ${primary ? "text-[#f1d89a]" : "text-white"}`}>{label}</span>
      <span className="text-right text-[11px] text-white/45 transition-colors group-hover:text-white/70">{hint}</span>
    </button>
  );
}
