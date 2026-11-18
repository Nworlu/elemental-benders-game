"use client";

import { useState, useSyncExternalStore } from "react";
import { useAccount } from "@/game/account/account";
import { useMyFighters } from "@/game/custom/customRegistry";
import { FEATURES } from "@/game/features";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, ROSTER } from "@/game/match/roster";
import { Controls } from "./Controls";
import { playerLevel } from "@/game/progress/progress";
import { useProgress } from "@/game/progress/progressStore";
import { tutorialSeen } from "@/game/tutorial/tutorial";
import { TitleHero } from "./TitleHero";
import { setVolumes, useVolumes } from "@/game/audio/audio";

const noSubscribe = () => () => {};

/** A warm glow behind each hero, by element (the hero's rim light, the embers). */
const GLOW: Record<string, string> = { fire: "#ff9a3c", water: "#7cc4ff", earth: "#c9d86a", air: "#ffe3a1" };

/**
 * The first screen: the title in gold on deep navy, one of the heroes in 3D
 * beside it (pick another below it), where to go, and what the game is.
 */
export function TitleScreen() {
  const [showControls, setShowControls] = useState(false);
  const account = useAccount();
  const mine = useMyFighters();
  const { progress } = useProgress();
  const { setup } = useMatch();
  // The tutorial is offered first until it has been played once (it is remembered in this browser; false on the server).
  const newPlayer = useSyncExternalStore(noSubscribe, () => !tutorialSeen(), () => false);
  // The hero shown: the player's own pick if it is one of the four, else Kael; the cards below change it.
  const [heroId, setHeroId] = useState(() => (ROSTER.some((r) => r.id === setup.p1) ? setup.p1 : "kael"));
  const hero = ROSTER.find((r) => r.id === heroId) ?? ROSTER[0];
  const level = playerLevel(progress).level;
  const volumes = useVolumes();
  const muted = volumes.sfx === 0 && volumes.music === 0;

  return (
    <div className="absolute inset-0 overflow-x-hidden overflow-y-auto bg-[#070b16] text-white">
      {/* The sky: deep navy, a warm haze behind the hero, and the faint shapes of far peaks. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_72%_42%,#1b2a4a_0%,#0b1222_55%,#070b16_100%)]" />
      <div className="pointer-events-none absolute inset-0 transition-[background] duration-700" style={{ background: `radial-gradient(circle at 70% 46%, ${GLOW[hero.element]}33 0%, transparent 32%)` }} />
      <svg className="pointer-events-none absolute inset-x-0 bottom-[28%] h-[38%] w-full opacity-[0.22]" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden>
        <path d="M0 300 L0 210 L120 150 L210 190 L330 80 L420 160 L520 120 L640 200 L760 60 L860 170 L980 110 L1080 180 L1200 130 L1200 300 Z" fill="#1d2b4c" />
        <path d="M0 300 L0 250 L160 210 L300 240 L470 180 L610 235 L790 190 L930 240 L1080 200 L1200 230 L1200 300 Z" fill="#111a30" />
      </svg>

      {/* The hero, in 3D, on the right (behind everything on a phone). */}
      <div className="absolute inset-y-0 right-0 w-[58%] max-md:inset-0 max-md:w-full max-md:opacity-45">
        <TitleHero heroId={hero.id} glow={GLOW[hero.element]} />
      </div>

      <div className="relative mx-auto flex min-h-full max-w-[1400px] flex-col px-[5vw] max-md:px-5">
        {/* Top bar: the mark and name; the player. */}
        <header className="flex items-center justify-between py-5">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark.svg" alt="" className="h-10 w-10" />
            <span className="font-display text-lg leading-none tracking-[0.12em] text-[#f1d89a] uppercase">Elemental<br />Benders</span>
          </div>
          <div className="flex items-center gap-3">
            {/* Sound on or off (the pause menu has the volumes). */}
            <button
              type="button"
              onClick={() => setVolumes(muted ? { sfx: 0.8, music: 0.45 } : { sfx: 0, music: 0 })}
              aria-label={muted ? "Turn sound on" : "Turn sound off"}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/30 text-white/70 backdrop-blur transition hover:border-white/50 hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 9v6h4l5 4V5L8 9z" />
                {muted ? <path d="M17 9l4 6M21 9l-4 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
              </svg>
            </button>
            <button type="button" onClick={() => matchActions.goProgress()} className="hidden items-center gap-2 rounded-full border border-[#e3c27a]/30 bg-black/30 px-4 py-2 text-xs tracking-[0.15em] text-[#f1d89a] backdrop-blur transition hover:border-[#e3c27a]/70 sm:flex">
              Level {level}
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
        </header>

        {/* The title, what it is, and where to go. */}
        <section className="flex flex-1 flex-col justify-center gap-8 py-6 md:max-w-[52%]">
          <div className="fade-up">
            <p className="text-xs font-semibold tracking-[0.35em] text-[#e3a84a] uppercase">Master the elements</p>
            <h1 className="mt-4 bg-gradient-to-b from-[#fff1c9] via-[#f0c46a] to-[#b9792b] bg-clip-text font-display text-[clamp(2.8rem,6.3vw,6rem)] leading-[0.92] font-bold tracking-wide text-transparent uppercase drop-shadow-[0_6px_24px_rgba(227,168,74,0.18)]">
              Elemental
              <br />
              Benders
            </h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-white/70">
              A martial arts action game of balance, mastery and elemental power. Four arts, four elements: draw water from the pools, tear stone from the ground, throw fire, and fight.
            </p>
          </div>

          <div className="fade-up flex flex-wrap gap-3" style={{ animationDelay: "100ms" }}>
            {newPlayer ? (
              <>
                <PrimaryButton onClick={() => void matchActions.startTutorial()} label="Start the tutorial" />
                <SecondaryButton onClick={() => matchActions.goSelect("versus")} label="Skip to a fight" />
              </>
            ) : (
              <>
                <PrimaryButton onClick={() => matchActions.goSelect("versus")} label="Play now" />
                <SecondaryButton onClick={() => matchActions.goOnline()} label="Play online" />
              </>
            )}
          </div>

          <nav className="fade-up flex flex-wrap gap-1 text-sm" style={{ animationDelay: "180ms" }}>
            {newPlayer && <MenuLink onClick={() => matchActions.goOnline()} label="Play online" />}
            <MenuLink onClick={() => matchActions.goStory()} label="Story" />
            <MenuLink onClick={() => matchActions.goSelect("training")} label="Training" />
            {!newPlayer && <MenuLink onClick={() => void matchActions.startTutorial()} label="Tutorial" />}
            {FEATURES.customFighters && <MenuLink onClick={() => matchActions.goCreator()} label={mine.length ? `Your fighters (${mine.length})` : "Create a fighter"} />}
            <MenuLink onClick={() => matchActions.goProgress()} label="Progress" />
            <MenuLink onClick={() => setShowControls((v) => !v)} label={showControls ? "Hide controls" : "Controls"} />
          </nav>

          {showControls && (
            <div className="fade-up max-w-md rounded-sm border border-white/10 bg-black/50 p-5 backdrop-blur">
              <Controls />
            </div>
          )}
        </section>

        {/* The four: pick one to see them. */}
        <section className="fade-up relative flex justify-end pb-4 max-md:justify-start" style={{ animationDelay: "240ms" }}>
          <div className="md:mr-[8%]">
            <p className="mb-2 text-[10px] tracking-[0.35em] text-white/45 uppercase">
              <span style={{ color: ELEMENT_COLOUR[hero.element] }}>{hero.name}</span> · {hero.element} · {hero.style}
            </p>
            <div className="flex gap-2">
              {ROSTER.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setHeroId(r.id)}
                  aria-label={`Show ${r.name}`}
                  className={`relative h-16 w-14 overflow-hidden rounded-sm border-2 transition ${r.id === hero.id ? "scale-105" : "opacity-60 grayscale-[40%] hover:opacity-100"}`}
                  style={{ borderColor: r.id === hero.id ? ELEMENT_COLOUR[r.element] : "rgba(255,255,255,0.15)" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.portrait} alt="" className="h-full w-full object-cover object-top" />
                  <span className="absolute inset-x-0 bottom-0 h-1" style={{ background: ELEMENT_COLOUR[r.element] }} />
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* What the game is. */}
        <section className="grid grid-cols-4 gap-4 border-t border-[#e3c27a]/15 py-7 max-md:grid-cols-2">
          <Feature icon={<IconFists />} title="Fluid combat" text="Real martial arts, combos that change as you move." />
          <Feature icon={<IconElements />} title="Four elements" text="Fire, water, earth and air, each its own art." />
          <Feature icon={<IconDuel />} title="Online duels" text="Fight a friend anywhere with a room code." />
          <Feature icon={<IconArenas />} title="Seven arenas" text="From temple terraces to sunken ruins." />
        </section>
      </div>
    </div>
  );
}

function PrimaryButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-md bg-gradient-to-b from-[#f6cf7a] to-[#d99a3a] px-8 py-3.5 font-display text-lg tracking-wide text-[#1a1206] shadow-[0_8px_30px_rgba(217,154,58,0.28)] transition hover:from-[#ffdc8f] hover:to-[#e6a947]"
    >
      <svg viewBox="0 0 12 12" className="h-3 w-3 fill-current" aria-hidden><path d="M2 1 L11 6 L2 11 Z" /></svg>
      {label}
    </button>
  );
}

function SecondaryButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-md border border-[#e3c27a]/50 bg-black/20 px-7 py-3.5 font-display text-lg tracking-wide text-[#f1d89a] backdrop-blur transition hover:border-[#e3c27a] hover:bg-[#e3c27a]/10">
      {label}
    </button>
  );
}

function MenuLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-sm px-3 py-1.5 text-white/60 transition hover:bg-white/5 hover:text-white">
      {label}
    </button>
  );
}

function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#e3c27a]/35 text-[#e3c27a]">{icon}</span>
      <span>
        <span className="block font-display text-base text-[#f1d89a]">{title}</span>
        <span className="mt-0.5 block text-xs leading-snug text-white/50">{text}</span>
      </span>
    </div>
  );
}

// Line icons, in the gold of the title.
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
function IconFists() {
  return <svg viewBox="0 0 24 24" className="h-5 w-5" {...stroke}><path d="M4 14l6-6M7 17l7-7M10 20l8-8M14 4l6 6" /></svg>;
}
function IconElements() {
  return <svg viewBox="0 0 24 24" className="h-5 w-5" {...stroke}><path d="M12 3c2 3 4 5 4 8a4 4 0 0 1-8 0c0-3 2-5 4-8z" /><path d="M4 20h16" /></svg>;
}
function IconDuel() {
  return <svg viewBox="0 0 24 24" className="h-5 w-5" {...stroke}><circle cx="8" cy="8" r="3" /><circle cx="16" cy="8" r="3" /><path d="M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5" /></svg>;
}
function IconArenas() {
  return <svg viewBox="0 0 24 24" className="h-5 w-5" {...stroke}><path d="M3 20l6-10 4 6 3-4 5 8z" /><circle cx="17" cy="6" r="2" /></svg>;
}
