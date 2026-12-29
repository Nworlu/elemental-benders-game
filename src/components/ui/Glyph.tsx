"use client";

import { Fragment } from "react";
import { useDevice } from "@/game/input/device";
import { keyLabel, promptParts } from "@/game/input/prompts";
import type { Device } from "@/game/input/prompts";

// The controls drawn as they look on what the player is holding: a PlayStation
// controller's shapes, Xbox's coloured letters, Nintendo's, or a keyboard's
// keys and the mouse. Each is named by its keyboard control ("Left click"), as
// everywhere else (see input/prompts.ts). Sized in em, so it sits in any text.

const DISC = "#11141c", RIM = "rgba(255,255,255,0.34)", INK = "#f4f1ea";

/** The face button each control is on, by position. */
const FACE: Readonly<Record<string, "down" | "right" | "left" | "up">> = {
  Space: "down", C: "right", "Left click": "left", LMB: "left", "Right click": "up", RMB: "up",
};
const LETTERS: Readonly<Record<"xbox" | "nintendo", Record<"down" | "right" | "left" | "up", readonly [string, string]>>> = {
  xbox: { down: ["A", "#86cf4c"], right: ["B", "#f4605a"], left: ["X", "#55aaf2"], up: ["Y", "#f7c832"] },
  nintendo: { down: ["B", INK], right: ["A", INK], left: ["Y", INK], up: ["X", INK] },
};
/** Which way the stick points for the movement keys. */
const STICK: Readonly<Record<string, number>> = { W: 0, D: 90, S: 180, A: 270 };

function Face({ at, device }: { at: "down" | "right" | "left" | "up"; device: Exclude<Device, "keys"> }) {
  const line = { fill: "none", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <>
      <circle cx="16" cy="16" r="14" fill={DISC} stroke={RIM} strokeWidth="1.5" />
      {device === "playstation" ? (
        at === "down" ? <path d="M10.6 10.6 21.4 21.4M21.4 10.6 10.6 21.4" stroke="#93bdf5" {...line} />
        : at === "right" ? <circle cx="16" cy="16" r="6.2" stroke="#f57f82" {...line} />
        : at === "left" ? <rect x="10.4" y="10.4" width="11.2" height="11.2" stroke="#eaa3d8" {...line} />
        : <path d="M16 9 22.6 20.4H9.4Z" stroke="#63d8b4" {...line} />
      ) : (
        <Letters x={16} text={LETTERS[device][at][0]} fill={LETTERS[device][at][1]} size={17} />
      )}
    </>
  );
}

function Letters({ x, y = 16, text, fill = INK, size = 13 }: { x: number; y?: number; text: string; fill?: string; size?: number }) {
  return (
    <text x={x} y={y} fill={fill} fontSize={size} fontWeight={700} textAnchor="middle" dominantBaseline="central" style={{ fontFamily: "var(--font-ui), system-ui, sans-serif" }}>
      {text}
    </text>
  );
}

/** The drawing for a control on a controller, and how wide it is (they are all 32 high). */
function padDrawing(control: string, device: Exclude<Device, "keys">): { w: number; art: React.ReactNode } {
  const face = FACE[control];
  if (face) return { w: 32, art: <Face at={face} device={device} /> };
  const name = keyLabel(control, device);
  const body = { fill: DISC, stroke: RIM, strokeWidth: 1.5 } as const;
  switch (control) {
    case "Q": case "V": // the bumpers: long and flat, rounded on the outside
      return { w: 42, art: <><path d={control === "V" ? "M12 6.5H38a3 3 0 0 1 3 3V22.5a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V17.5a11 11 0 0 1 11-11Z" : "M30 6.5H4a3 3 0 0 0-3 3V22.5a3 3 0 0 0 3 3H38a3 3 0 0 0 3-3V17.5a11 11 0 0 0-11-11Z"} {...body} /><Letters x={21} y={16.8} text={name} /></> };
    case "E": case "G": // the triggers: taller, a rounded top
      return { w: 36, art: <><path d="M10 1.5H26a9 9 0 0 1 9 9V27a3.5 3.5 0 0 1-3.5 3.5H4.5A3.5 3.5 0 0 1 1 27V10.5a9 9 0 0 1 9-9Z" {...body} /><Letters x={18} y={17} text={name} /></> };
    case "R": case "X": // the D-pad, the arm to press lit
      return { w: 32, art: <><path d="M11.5 2h9a1.5 1.5 0 0 1 1.5 1.5V10h6.5A1.5 1.5 0 0 1 30 11.5v9a1.5 1.5 0 0 1-1.5 1.5H22v6.5a1.5 1.5 0 0 1-1.5 1.5h-9a1.5 1.5 0 0 1-1.5-1.5V22H3.5A1.5 1.5 0 0 1 2 20.5v-9A1.5 1.5 0 0 1 3.5 10H10V3.5A1.5 1.5 0 0 1 11.5 2Z" {...body} /><path d="M16 3.8 20.4 8.6V13L16 16.6 11.6 13V8.6Z" fill={INK} transform={control === "X" ? "rotate(180 16 16)" : undefined} /></> };
    case "W": case "A": case "S": case "D": // the stick, pushed that way
      return { w: 32, art: <><circle cx="16" cy="16" r="14" {...body} strokeDasharray="2.5 3" /><g transform={`rotate(${STICK[control]} 16 16)`}><circle cx="16" cy="13" r="7.2" fill="#2b303d" stroke={INK} strokeWidth="1.6" /><path d="M16 9.6 19.4 14.4H12.6Z" fill={INK} /></g></> };
    case "Shift": case "F": case "Left stick": case "Right stick": { // the sticks (pressed in, for L3 and R3)
      const click = control === "Shift" || control === "F";
      const side = control === "Shift" || control === "Left stick" ? "L" : "R";
      return { w: 32, art: <><circle cx="16" cy="16" r="14" {...body} strokeDasharray={click ? undefined : "2.5 3"} /><circle cx="16" cy="16" r="10" fill="#2b303d" stroke={INK} strokeWidth="1.4" /><Letters x={16} y={16.5} text={click ? `${side}3` : side} size={click ? 11 : 12} /></> };
    }
    case "Esc": case "M": { // the two small ones in the middle
      const lines = control === "Esc";
      if (device === "nintendo") return { w: 32, art: <><circle cx="16" cy="16" r="12" {...body} /><path d={lines ? "M16 10.5v11M10.5 16h11" : "M10.5 16h11"} stroke={INK} strokeWidth="2.6" strokeLinecap="round" /></> };
      if (device === "xbox" && !lines) return { w: 32, art: <><circle cx="16" cy="16" r="12" {...body} /><path d="M10.5 10.5h7.5v6h-7.5zM14 16.5v5h7.5v-7.5H18" fill="none" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" /></> };
      if (device === "xbox") return { w: 32, art: <><circle cx="16" cy="16" r="12" {...body} /><path d="M11 11.8h10M11 16h10M11 20.2h10" stroke={INK} strokeWidth="1.9" strokeLinecap="round" /></> };
      // (PlayStation: a small upright pill, three bars over it for Options, three rays for Create)
      return { w: 26, art: <><rect x="7.5" y="12" width="11" height="18" rx="5.5" {...body} stroke={INK} /><path d={lines ? "M7.5 2.2h11M7.5 5.4h11M7.5 8.6h11" : "M6.5 3 8.6 8.4M13 1.8V8M19.5 3 17.4 8.4"} stroke={INK} strokeWidth="1.7" strokeLinecap="round" /></> };
    }
  }
  const w = Math.max(30, 14 + name.length * 7.5);
  return { w, art: <><rect x="1" y="4" width={w - 2} height="24" rx="6" {...body} /><Letters x={w / 2} y={16.8} text={name} /></> };
}

/** A key, or the mouse with the button to press lit. */
function keyDrawing(control: string): { w: number; art: React.ReactNode } {
  if (/click|LMB|RMB/.test(control)) {
    const left = control === "Left click" || control === "LMB";
    return { w: 26, art: <><rect x="3" y="2" width="20" height="28" rx="10" fill={DISC} stroke={RIM} strokeWidth="1.5" /><path d={left ? "M12.2 3H12a8 8 0 0 0-8 8v3h8.2Z" : "M13.8 3H14a8 8 0 0 1 8 8v3h-8.2Z"} fill={INK} /></> };
  }
  const w = Math.max(28, 14 + control.length * 7.5);
  return { w, art: <><rect x="1" y="3" width={w - 2} height="26" rx="5" fill="#05070b" /><rect x="1" y="2" width={w - 2} height="24" rx="5" fill="#1b1f2a" stroke={RIM} strokeWidth="1.5" /><Letters x={w / 2} y={14.6} text={control} size={14} /></> };
}

/** One control, drawn. `size` is its height in em. */
export function Glyph({ control, size = 1.75, className = "" }: { control: string; size?: number; className?: string }) {
  const device = useDevice();
  const { w, art } = device === "keys" ? keyDrawing(control) : padDrawing(control, device);
  return (
    <svg
      viewBox={`0 0 ${w} 32`} role="img" aria-label={keyLabel(control, device)}
      className={`inline-block shrink-0 align-middle ${className}`} style={{ height: `${size}em`, width: `${(size * w) / 32}em` }}
    >
      {art}
    </svg>
  );
}

/** Text with its controls drawn: "W + Left click" shows the stick pushed up, a plus, and the button. */
export function Prompt({ text, size }: { text: string; size?: number }) {
  return (
    <>
      {promptParts(text).map((p, i) => ("control" in p ? <Glyph key={i} control={p.control} size={size} /> : <Fragment key={i}>{p.text}</Fragment>))}
    </>
  );
}
