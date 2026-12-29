"use client";

import { setQuality, useQuality } from "@/game/graphics";
import { BUFFER_LABEL, BUFFER_SETTINGS, setBuffer, useBuffer } from "@/game/inputBuffer";
import { markTutorialSeen, skipStep } from "@/game/tutorial/tutorial";
import { setVolumes, useVolumes } from "@/game/audio/audio";
import { useState } from "react";
import { allFighters } from "@/game/fighters/fighter";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { useDevice } from "@/game/input/device";
import { setVibration, useVibration } from "@/game/input/rumble";
import { Controls } from "./Controls";
import { MoveList } from "./MoveList";

type Tab = "moves" | "foe" | "controls";

const lock = () => matchActions.play();

/**
 * Shown while the pointer is free: before the first click ("click to fight")
 * and after Esc (paused). The fight holds still underneath.
 */
export function PauseOverlay() {
  const { locked, screen, phase, round, banner, online, trying, tutorial } = useMatch();
  const quality = useQuality();
  const buffer = useBuffer();
  const pad = useDevice() !== "keys";
  const vibration = useVibration();
  const volumes = useVolumes();
  const [tab, setTab] = useState<Tab>("moves");
  if (locked) return null;
  if (screen === "versus" && phase === "over") return null; // the result screen has its own buttons
  const starting = screen === "versus" ? round === 1 && phase === "intro" : false;
  // Online the fight goes on behind this menu: the other player is still playing.
  const title = starting ? "Ready?" : online ? "Menu · the fight goes on" : screen === "training" && !banner ? "Training" : "Paused";
  const fighters = allFighters();
  const me = fighters.find((f) => f.human);
  const foe = fighters.find((f) => !f.human);
  const tabs: [Tab, string][] = [["moves", "Your moves"], ...(foe ? [["foe", online ? "Opponent's moves" : "CPU's moves"] as [Tab, string]] : []), ["controls", "Controls"]];

  return (
    <div className="absolute inset-0 grid place-items-center bg-black/55 text-white backdrop-blur-[2px]">
      <div className="fade-up flex max-h-[92vh] w-[min(94vw,760px)] flex-col items-center gap-5 overflow-y-auto py-4 text-center">
        <h2 className="font-display text-5xl tracking-wide">{title}</h2>
        <button
          type="button"
          onClick={lock}
          data-pad="default"
          className="border border-[#e3c27a] bg-[#e3c27a] px-12 py-3 font-display text-lg tracking-widest text-[#14110a] hover:bg-[#f1d89a]"
        >
          {starting ? pad ? "Fight" : "Click to fight" : "Resume"}
        </button>
        <div className="flex flex-wrap justify-center gap-3">
          {screen === "versus" && !starting && !online && (
            <SmallButton
              onClick={() => {
                matchActions.rematch();
                lock();
              }}
              label="Restart match"
            />
          )}
          <SmallButton onClick={() => setQuality(quality === "high" ? "low" : "high")} label={`Graphics: ${quality === "high" ? "High" : "Low"}`} />
          {/* Sound and music volume. */}
          <VolumeSlider label="Sound" value={volumes.sfx} onChange={(sfx) => setVolumes({ sfx })} />
          <VolumeSlider label="Music" value={volumes.music} onChange={(music) => setVolumes({ music })} />
          {/* How long an early press is remembered: Short, Normal or Long (cycles). */}
          <SmallButton
            onClick={() => setBuffer(BUFFER_SETTINGS[(BUFFER_SETTINGS.indexOf(buffer) + 1) % BUFFER_SETTINGS.length])}
            label={`Input buffer: ${BUFFER_LABEL[buffer]}`}
          />
          {pad && <SmallButton onClick={() => setVibration(!vibration)} label={`Vibration: ${vibration ? "On" : "Off"}`} />}
          {/* The tutorial: move on past a step, or leave it. */}
          {tutorial && <SmallButton onClick={() => { skipStep(); lock(); }} label="Skip this step" />}
          {tutorial && <SmallButton onClick={() => { markTutorialSeen(); matchActions.goTitle(); }} label="End tutorial" />}
          {trying ? (
            <SmallButton onClick={() => matchActions.backToCreator()} label="Back to the creator" />
          ) : (
            <>
              <SmallButton onClick={() => (online ? matchActions.goOnline() : matchActions.goSelect(screen === "training" ? "training" : "versus"))} label={online ? "Leave match" : "Change fighters"} />
              <SmallButton onClick={() => matchActions.goTitle()} label="Main menu" />
            </>
          )}
        </div>
        <div className="w-full rounded-sm border border-white/10 bg-black/40 text-left">
          <div className="flex border-b border-white/10">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-4 py-2.5 text-[11px] tracking-[0.2em] uppercase ${tab === id ? "border-b-2 border-[#e3c27a] text-white" : "text-white/50 hover:text-white"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="p-5">
            {tab === "controls" && <Controls />}
            {tab === "moves" && me && <MoveList kit={me.kit} />}
            {tab === "foe" && foe && <MoveList kit={foe.kit} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function SmallButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="border border-white/25 px-5 py-2.5 text-xs tracking-[0.25em] uppercase hover:border-white/70">
      {label}
    </button>
  );
}

function VolumeSlider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-3 border border-white/20 px-4 py-2 text-xs tracking-[0.2em] text-white/75 uppercase">
      <span className="w-12">{label}</span>
      <input
        type="range" min={0} max={1} step={0.05} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-28 cursor-pointer accent-[#e3c27a]"
        aria-label={`${label} volume`}
      />
      <span className="w-8 text-right tabular-nums">{Math.round(value * 100)}</span>
    </label>
  );
}
