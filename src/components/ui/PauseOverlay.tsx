"use client";

import { setMotionBlur, setQuality, useMotionBlur, useQuality } from "@/game/graphics";
import { BUFFER_LABEL, BUFFER_SETTINGS, setBuffer, useBuffer } from "@/game/inputBuffer";
import { STEPS, markTutorialSeen, skipStep, useTutorial } from "@/game/tutorial/tutorial";
import { setVolumes, useVolumes } from "@/game/audio/audio";
import { useState } from "react";
import { allFighters } from "@/game/fighters/fighter";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { ELEMENT_COLOUR } from "@/game/match/roster";
import { useDevice } from "@/game/input/device";
import { setVibration, useVibration } from "@/game/input/rumble";
import { Controls } from "./Controls";
import { MoveList } from "./MoveList";

type Tab = "moves" | "foe" | "controls" | "settings";

const lock = () => matchActions.play();

/**
 * Shown while the pointer is free: before the first click ("click to fight")
 * and after Esc (paused). The fight holds still behind it. What to do is on the
 * left; what to look up or change is on the right, in tabs (the bumpers turn them).
 */
export function PauseOverlay() {
  const { locked, screen, phase, round, banner, online, trying, tutorial } = useMatch();
  const taught = useTutorial().step >= STEPS.length;
  const pad = useDevice() !== "keys";
  const [tab, setTab] = useState<Tab>("moves");
  if (locked) return null;
  if (screen === "versus" && phase === "over") return null; // the result screen has its own buttons
  if (tutorial && taught) return null; // (and so has the end of the tutorial)
  const starting = screen === "versus" ? round === 1 && phase === "intro" : false;
  // Online the fight goes on behind this menu: the other player is still playing.
  const title = starting ? "Ready?" : online ? "Menu" : screen === "training" && !banner ? "Training" : "Paused";
  const fighters = allFighters();
  const me = fighters.find((f) => f.human);
  const foe = fighters.find((f) => !f.human);
  const tabs: [Tab, string][] = [["moves", "Your moves"], ...(foe ? [["foe", online ? "Opponent's moves" : "CPU's moves"] as [Tab, string]] : []), ["controls", "Controls"], ["settings", "Settings"]];
  const accent = me ? ELEMENT_COLOUR[me.kit.element] : "#e3c27a";
  const go = starting ? (pad ? "Fight" : "Click to fight") : "Resume";

  return (
    <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(7,9,14,0.96)_0%,rgba(7,9,14,0.86)_34%,rgba(7,9,14,0.62)_100%)] text-white" style={{ "--accent": accent } as React.CSSProperties}>
      <div className="fade-up flex h-full gap-[4vw] px-[5vw] pt-[7vh] pb-[4.2rem] max-md:flex-col max-md:overflow-y-auto">
        <div className="flex w-[19rem] shrink-0 flex-col max-md:w-full">
          <h2 className="font-display text-6xl leading-none font-bold">{title}</h2>
          <p className="mt-2 h-7 font-ui text-lg font-medium text-white/70">
            {online ? "The fight goes on behind this menu." : me ? `${me.kit.name}, ${me.kit.styleName}` : ""}
          </p>
          <button type="button" onClick={lock} data-pad="default start back" data-pad-label={starting ? "Fight" : "Resume"} className="act mt-5 mb-3 px-6 py-3.5 text-left font-ui text-[1.7rem] leading-none font-bold">
            {go}
          </button>
          {screen === "versus" && !starting && !online && (
            <Row
              onClick={() => {
                matchActions.rematch();
                lock();
              }}
              label="Restart match"
            />
          )}
          {/* The tutorial: move on past a step, or leave it. */}
          {tutorial && <Row onClick={() => { skipStep(); lock(); }} label="Skip this step" />}
          {tutorial && <Row onClick={() => { markTutorialSeen(); matchActions.goTitle(); }} label="End tutorial" />}
          {trying ? (
            <Row onClick={() => matchActions.backToCreator()} label="Back to the creator" />
          ) : (
            <>
              <Row onClick={() => (online ? matchActions.goOnline() : matchActions.goSelect(screen === "training" ? "training" : "versus"))} label={online ? "Leave match" : "Change fighters"} />
              <Row onClick={() => matchActions.goTitle()} label="Main menu" />
            </>
          )}
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div role="tablist" className="flex shrink-0 gap-7 border-b border-white/20 font-ui text-xl font-semibold">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                data-pad="tab"
                onClick={() => setTab(id)}
                className={`-mb-px border-b-[0.2rem] pb-2.5 transition-colors ${tab === id ? "border-[#f1d89a] text-white" : "border-transparent text-white/60 hover:text-white"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div key={tab} className="min-h-0 flex-1 overflow-y-auto py-5 pr-3" data-pad-scroll>
            {tab === "controls" && <Controls />}
            {tab === "moves" && me && <MoveList kit={me.kit} />}
            {tab === "foe" && foe && <MoveList kit={foe.kit} />}
            {tab === "settings" && <Settings pad={pad} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="row px-4 py-2.5 text-left font-ui text-[1.4rem] leading-none font-semibold text-white/75">
      {label}
    </button>
  );
}

/** Graphics, sound and how the controls feel: up and down to a line, left and right to change it. */
function Settings({ pad }: { pad: boolean }) {
  const quality = useQuality();
  const blur = useMotionBlur();
  const buffer = useBuffer();
  const volumes = useVolumes();
  const vibration = useVibration();
  return (
    <div className="flex max-w-3xl flex-col gap-1">
      <Slider label="Sound" value={volumes.sfx} onChange={(sfx) => setVolumes({ sfx })} />
      <Slider label="Music" value={volumes.music} onChange={(music) => setVolumes({ music })} />
      <Option label="Graphics" hint="Low leaves out soft shadows and glow, for a slower machine." options={["Low", "High"]} at={quality === "high" ? 1 : 0} onPick={(i) => setQuality(i === 1 ? "high" : "low")} />
      {quality === "high" && <Option label="Motion blur" hint="Fast moves and quick turns leave a streak." options={["Off", "On"]} at={blur ? 1 : 0} onPick={(i) => setMotionBlur(i === 1)} />}
      <Option label="Input buffer" hint="How long a button pressed a little early is remembered." options={BUFFER_SETTINGS.map((b) => BUFFER_LABEL[b])} at={BUFFER_SETTINGS.indexOf(buffer)} onPick={(i) => setBuffer(BUFFER_SETTINGS[i])} />
      {pad && <Option label="Vibration" hint="On heavy hits, knockdowns and parries." options={["Off", "On"]} at={vibration ? 1 : 0} onPick={(i) => setVibration(i === 1)} />}
    </div>
  );
}

const LINE = "row grid w-full grid-cols-[1fr_18rem] items-center gap-6 px-4 py-3 text-left font-ui text-xl font-semibold text-white/85";

/** A setting with a few choices. Pressing it goes to the next one, round to the first. */
function Option({ label, hint, options, at, onPick }: { label: string; hint: string; options: readonly string[]; at: number; onPick: (i: number) => void }) {
  const n = options.length;
  return (
    <button
      type="button"
      data-pad="option"
      onClick={() => onPick((at + 1) % n)}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        const to = at + (e.key === "ArrowRight" ? 1 : -1);
        if (to >= 0 && to < n) onPick(to);
      }}
      className={LINE}
    >
      <span>
        {label}
        <span className="block text-base leading-snug font-medium text-white/65">{hint}</span>
      </span>
      <span className="flex items-center justify-between">
        <span aria-hidden className={at > 0 ? "" : "opacity-25"}>◀</span>
        {options[at]}
        <span aria-hidden className={at < n - 1 ? "" : "opacity-25"}>▶</span>
      </span>
    </button>
  );
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className={`${LINE} has-[:focus]:text-white`}>
      {label}
      <span className="flex items-center gap-4">
        <input
          type="range" min={0} max={1} step={0.05} value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 min-w-0 flex-1 cursor-pointer accent-[#f1d89a]"
          aria-label={`${label} volume`}
        />
        <span className="w-10 text-right tabular-nums">{Math.round(value * 100)}</span>
      </span>
    </label>
  );
}
