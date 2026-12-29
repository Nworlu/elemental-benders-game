"use client";

import { useEffect, useState } from "react";
import { added, closeTyping, erased, useTyping, writeField } from "@/game/input/padType";
import { Glyph } from "./Glyph";

const LETTERS = ["1234567890", "qwertyuiop", "asdfghjkl@", "zxcvbnm.-_"];
const SYMBOLS = ["1234567890", "!@#$%^&*()", "~`+={}[]|\\", ":;\"',.<>/?"];

/** The keyboard a controller types with. It covers the screen's lower half, over whatever has the text field. */
export function PadKeyboard() {
  const field = useTyping();
  return field ? <Keys field={field} /> : null;
}

/** What a field is for, as its label or its placeholder says. */
const nameOf = (el: HTMLInputElement) => el.getAttribute("aria-label") || el.labels?.[0]?.textContent || el.placeholder || "Type";

function Keys({ field }: { field: HTMLInputElement }) {
  const [name] = useState(() => nameOf(field));
  const [value, setValue] = useState(field.value);
  const [upper, setUpper] = useState(false);
  const [symbols, setSymbols] = useState(false);
  const secret = field.type === "password";
  const [shown, setShown] = useState(!secret);
  const rows = symbols ? SYMBOLS : LETTERS;

  // The field is the truth (it may change what is typed, as a room code's capitals do, or go away with its screen).
  useEffect(() => {
    const id = setInterval(() => (field.isConnected ? setValue(field.value) : closeTyping()), 50);
    return () => clearInterval(id);
  }, [field]);

  const type = (ch: string) => {
    writeField(field, added(field.value, upper ? ch.toUpperCase() : ch, field.maxLength));
    setValue(field.value);
    setUpper(false); // (Shift is for one letter)
  };
  const erase = () => {
    writeField(field, erased(field.value));
    setValue(field.value);
  };

  const key = "grid h-12 place-items-center bg-white/10 text-2xl leading-none font-semibold text-white transition-colors hover:bg-white/20 focus:bg-[#e3c27a] focus:text-[#171106]";
  const wide = "flex h-12 items-center justify-center gap-2 bg-white/10 px-3 text-lg leading-none font-semibold text-white transition-colors hover:bg-white/20 focus:bg-[#e3c27a] focus:text-[#171106]";
  const tab = (on: boolean) => `border-b-[0.2rem] px-3 pb-1 text-lg font-semibold ${on ? "border-[#f1d89a] text-white" : "border-transparent text-white/60"}`;
  return (
    <div data-pad-modal role="dialog" aria-modal aria-label={`Keyboard: ${name}`} className="fixed inset-0 z-50 flex flex-col justify-end bg-[linear-gradient(180deg,rgba(7,9,14,0.35),rgba(7,9,14,0.92)_45%)] font-ui text-white">
      <div className="fade-up mx-auto w-[min(46rem,96vw)] bg-[#12151e] p-5 max-md:p-3" style={{ marginBottom: "4rem" }}>
        <div className="flex items-end justify-between gap-4">
          <p className="truncate text-lg font-semibold text-[#f1d89a]">{name}</p>
          <div role="tablist" className="flex shrink-0 gap-1">
            <button type="button" role="tab" data-pad="tab" aria-selected={!symbols} onClick={() => setSymbols(false)} className={tab(!symbols)}>Letters</button>
            <button type="button" role="tab" data-pad="tab" aria-selected={symbols} onClick={() => setSymbols(true)} className={tab(symbols)}>Symbols</button>
          </div>
        </div>
        {/* What has been typed: its end stays in view. */}
        <div className="mt-2 mb-4 flex h-14 items-center justify-end overflow-hidden bg-black/50 px-4">
          <span className="mr-auto flex items-center text-2xl font-medium whitespace-pre">
            {shown ? value : "•".repeat(value.length)}
            <span aria-hidden className="ml-0.5 h-7 w-0.5 animate-pulse bg-[#f1d89a]" />
          </span>
        </div>
        <div className="grid grid-cols-10 gap-1.5">
          {/* (keys keep their places when the letters change, so the selection stays where it is) */}
          {rows.flatMap((row, r) => [...row].map((ch, c) => (
            <button key={`${r}-${c}`} type="button" data-pad={r === 1 && c === 0 ? "default" : undefined} onClick={() => type(ch)} className={key}>
              {upper ? ch.toUpperCase() : ch}
            </button>
          )))}
        </div>
        <div className="mt-1.5 flex gap-1.5">
          <button type="button" data-pad="shift" aria-pressed={upper} onClick={() => setUpper((v) => !v)} className={`${wide} flex-1 ${upper ? "outline-2 -outline-offset-2 outline-[#f1d89a]" : ""}`}><Glyph control="G" size={1.5} /> Shift</button>
          {secret && <button type="button" onClick={() => setShown((v) => !v)} className={`${wide} flex-1`}>{shown ? "Hide" : "Show"}</button>}
          {field.type === "email" && <button type="button" onClick={() => type(".com")} className={`${wide} flex-1`}>.com</button>}
          <button type="button" data-pad="space" onClick={() => type(" ")} className={`${wide} flex-[2]`}><Glyph control="RMB" size={1.5} /> Space</button>
          <button type="button" data-pad="erase" onClick={erase} className={`${wide} flex-1`}><Glyph control="LMB" size={1.5} /> Erase</button>
          <button type="button" data-pad="start back" data-pad-label="Done" onClick={closeTyping} className={`${wide} flex-1`}>Done</button>
        </div>
      </div>
    </div>
  );
}
