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

type Item = { id: string; label: string; hint: string; go: () => void };

/** The first screen: the title, where to go, and the four masters, one stepping forward for whatever is selected. */
export function TitleScreen() {
  const [showControls, setShowControls] = useState(false);
  const account = useAccount();
  const mine = useMyFighters();
  const { progress } = useProgress();
  // The tutorial is offered first until it has been played once (it is remembered in this browser; false on the server).
  const newPlayer = useSyncExternalStore(noSubscribe, () => !tutorialSeen(), () => false);
  const volumes = useVolumes();
  const muted = volumes.sfx === 0 && volumes.music === 0;

  const tutorial: Item = { id: "tutorial", label: "Tutorial", hint: newPlayer ? "New here? Learn to fight in two minutes." : "Move, combos, guard, parry, specials.", go: () => void matchActions.startTutorial() };
  const items: Item[] = [
    ...(newPlayer ? [tutorial] : []),
    { id: "versus", label: "Versus CPU", hint: "Pick fighters, a difficulty and an arena.", go: () => matchActions.goSelect("versus") },
    { id: "story", label: "Story", hint: "Chapter 1: The Four Schools.", go: () => matchActions.goStory() },
    { id: "online", label: "Play Online", hint: "Fight a friend with a room code.", go: () => matchActions.goOnline() },
    { id: "training", label: "Training", hint: "Practise your moves on straw dummies.", go: () => matchActions.goSelect("training") },
    ...(FEATURES.customFighters ? [{ id: "create", label: "Create Fighter", hint: mine.length ? `Make another. You have ${mine.length}.` : "Your own bender: look, element, combos.", go: () => matchActions.goCreator() }] : []),
    { id: "progress", label: "Progress", hint: `Level ${playerLevel(progress).level}. Mastery, titles and challenges.`, go: () => matchActions.goProgress() },
    ...(newPlayer ? [] : [tutorial]),
    { id: "controls", label: "Controls", hint: "Keyboard, mouse and controller.", go: () => setShowControls((v) => !v) },
  ];
  const [hot, setHot] = useState(0);
  const at = Math.min(hot, items.length - 1);
  // Each row calls one of the masters forward, in the order of the elements.
  const master = at % MASTERS.length;
  const accent = ELEMENT_COLOUR[MASTERS[master].element];

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#0b0d12] text-white" style={{ "--accent": accent } as React.CSSProperties}>
      {/* The four masters in slanted panels; the one called forward opens up in full colour. */}
      <div className="absolute inset-y-0 -right-[6vw] left-[34vw] flex -skew-x-[8deg] gap-1 max-md:left-0 max-md:opacity-35">
        {MASTERS.map((r, i) => {
          const on = i === master;
          return (
            <div key={r.id} className="relative h-full basis-0 overflow-hidden transition-[flex-grow] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none" style={{ flexGrow: on ? 2.1 : 1 }}>
              <div className={`absolute inset-y-0 -inset-x-[14vh] skew-x-[8deg] transition duration-500 ${on ? "" : "brightness-[0.45] saturate-[0.55]"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.portrait} alt="" className="drift h-full w-full object-cover object-top" style={{ animationDelay: `${-i * 4}s` }} />
              </div>
              <div className="absolute inset-0 transition-opacity duration-500" style={{ opacity: on ? 1 : 0.35, background: `linear-gradient(180deg, transparent 45%, ${ELEMENT_COLOUR[r.element]} 125%)` }} />
              <div className={`absolute bottom-[5.2rem] ${i === 0 ? "left-[13rem]" : "left-7"} skew-x-[8deg] transition-opacity duration-300 ${on ? "opacity-100" : "opacity-0"}`}>
                <p className="font-display text-4xl leading-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)]">{r.name}</p>
                <p className="mt-1.5 font-ui text-lg font-semibold whitespace-nowrap text-white/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">{r.style}</p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(98deg,#0b0d12_32%,rgba(11,13,18,0.86)_39%,transparent_52%)]" />

      <div className="relative flex h-full w-[min(100vw,36rem)] flex-col justify-center gap-6 pt-4 pb-14 pl-[5vw] max-md:px-6">
        <div className="fade-up">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark.svg" alt="" className="h-20 w-20 shrink-0" />
            <h1 className="font-display text-[3.4rem] leading-[0.92] font-bold">
              Elemental
              <br />
              Benders
            </h1>
          </div>
        </div>

        <nav className="fade-up flex flex-col" style={{ animationDelay: "120ms" }}>
          {items.map((it, i) => (
            <button
              key={it.id}
              type="button"
              data-pad={i === 0 ? "default" : undefined}
              onClick={it.go}
              onFocus={() => setHot(i)}
              onMouseEnter={() => setHot(i)}
              className="row w-80 px-4 py-[0.42rem] text-left font-ui text-[1.72rem] leading-none font-semibold text-white/70 max-md:w-full"
            >
              {it.label}
            </button>
          ))}
        </nav>
        {/* What the selected row is, on one line that never moves the menu. */}
        <p key={items[at].id} className="fade-up h-6 px-4 font-ui text-lg font-medium text-white/80">{items[at].hint}</p>
      </div>

      {/* Top right: sound on or off (the pause menu has the volumes), and who is playing. */}
      <div className="absolute top-5 right-6 z-10 flex items-center gap-2 font-ui">
        <button
          type="button"
          onClick={() => setVolumes(muted ? { sfx: 0.8, music: 0.45 } : { sfx: 0, music: 0 })}
          aria-label={muted ? "Turn sound on" : "Turn sound off"}
          className="grid h-11 w-11 place-items-center bg-black/55 text-white/85 transition hover:bg-black/80 hover:text-white focus:text-white"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 9v6h4l5 4V5L8 9z" />
            {muted ? <path d="M17 9l4 6M21 9l-4 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
          </svg>
        </button>
        {account.status !== "off" && (
          <button
            type="button"
            onClick={() => matchActions.goAccount()}
            className="flex h-11 items-center gap-2.5 bg-black/55 px-4 text-lg font-semibold text-white/90 transition hover:bg-black/80 hover:text-white"
          >
            <span className={`h-2.5 w-2.5 rotate-45 ${account.status === "signed-in" ? "bg-emerald-400" : "bg-white/40"}`} />
            {account.status === "signed-in" ? account.player?.name : "Sign in"}
          </button>
        )}
      </div>

      {showControls && (
        <div className="fade-up absolute top-20 right-6 bottom-16 z-10 w-[min(92vw,40rem)] overflow-y-auto bg-[#0b0d12]/94 p-6" data-pad-scroll>
          <h2 className="mb-4 font-display text-3xl">Controls</h2>
          <Controls />
        </div>
      )}
      {/* (with the controls open, back closes them) */}
      {showControls && <button type="button" data-pad="back skip" data-pad-label="Close" onClick={() => setShowControls(false)} className="absolute top-24 right-10 z-20 font-ui text-lg font-semibold text-white/75 hover:text-white">Close</button>}
    </div>
  );
}
