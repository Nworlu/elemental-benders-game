"use client";

// A story scene, over the arena: letterbox bars, the speaker's portrait and name,
// the line typing out, and the answers when the player has a choice. Click,
// Space or Enter: finish the line, then the next one. Esc or Skip: the rest of
// the scene. 1, 2, 3: an answer. (The camera and the fighters' bows and poses
// are played in the arena itself: see camera/ThirdPersonCamera and PlayerModel.)

import { useEffect, useRef, useState } from "react";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { useDevice, usePrompts } from "@/game/input/device";
import { ELEMENT_COLOUR, rosterEntry } from "@/game/match/roster";
import { CAST, chapterById, isChoice } from "@/game/story/chapters";
import type { Line } from "@/game/story/chapters";
import { SEVERED_CAST } from "@/game/story/severed";

/** Characters a second as a line types out. */
const TYPE_RATE = 48;

type Speaker = { name: string; portrait: string; colour: string; narrator: boolean };

function speakerOf(who: string, heroId: string, foeId: string): Speaker {
  if (who === "narrator") return { name: "", portrait: "", colour: CAST.narrator.colour, narrator: true };
  const id = who === "hero" ? heroId : who === "foe" ? foeId : who;
  const cast = CAST[SEVERED_CAST[id] ?? id];
  if (cast) return { name: cast.name, portrait: cast.portrait, colour: cast.colour, narrator: false };
  const r = rosterEntry(id);
  if (r) return { name: r.name, portrait: r.portrait, colour: ELEMENT_COLOUR[r.element], narrator: false };
  return { name: who, portrait: "", colour: "#e3c27a", narrator: false };
}

export function StoryOverlay() {
  const { scene, setup, story } = useMatch();
  const pad = useDevice() !== "keys";
  const label = usePrompts();
  const beat = scene ? scene.beats[scene.at] : undefined;
  const choice = beat && isChoice(beat) ? beat : null;
  const line: Line | null = beat && !isChoice(beat) ? beat : null;
  const text = line?.text ?? "";
  // How much of the line has typed out (for the line it was counted on: a new line starts from nothing).
  const key = `${scene?.seq}:${scene?.at}`;
  const [count, setCount] = useState({ key: "", n: 0 });
  const typed = count.key === key ? count.n : 0;
  useEffect(() => {
    if (!text) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const n = Math.min(text.length, Math.floor(((performance.now() - start) / 1000) * TYPE_RATE));
      setCount({ key, n });
      if (n >= text.length) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
  }, [key, text]);

  // Advance: finish the line first, then on to the next.
  const advance = () => {
    if (choice) return;
    if (typed < text.length) setCount({ key, n: text.length });
    else matchActions.sceneNext();
  };
  // (the key and mouse listeners below always call the latest)
  const advanceRef = useRef(advance);
  useEffect(() => {
    advanceRef.current = advance;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        matchActions.sceneSkip();
      } else if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        advanceRef.current();
      } else if (/^Digit[1-9]$/.test(e.code)) {
        matchActions.sceneNext(Number(e.code.slice(5)) - 1);
      }
    };
    // (a scene in the middle of a fight keeps the mouse captured: a click anywhere goes on)
    const onDown = (e: MouseEvent) => {
      if (document.pointerLockElement && e.button === 0) advanceRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown, true);
    };
  }, []);

  if (!scene || !beat) return null;
  const chapter = story ? chapterById(story.chapter) : undefined;
  const fight = chapter && story ? chapter.fights[story.fight] : undefined;
  const who = line ? speakerOf(line.who, setup.p1, setup.cpu) : speakerOf("hero", setup.p1, setup.cpu);
  const done = typed >= text.length;

  return (
    <div className="absolute inset-0 z-30 select-none" onClick={advance}>
      {/* Letterbox. */}
      <div className="letterbox-in absolute inset-x-0 top-0 h-[11vh] bg-black" />
      <div className="letterbox-in absolute inset-x-0 bottom-0 h-[11vh] bg-black" />

      {/* Where we are, and the way out. */}
      <div className="absolute inset-x-0 top-0 flex h-[11vh] items-center justify-between px-8">
        <p className="text-[10px] tracking-[0.35em] text-[#e3a84a] uppercase">
          {chapter ? `Chapter ${chapter.number}` : "Story"}
          {fight ? ` · ${fight.title}` : ""}
        </p>
        <button
          type="button"
          data-pad="skip"
          onClick={(e) => {
            e.stopPropagation();
            matchActions.sceneSkip();
          }}
          className="text-[11px] tracking-[0.25em] text-white/50 uppercase hover:text-white"
        >
          Skip scene › <span className="text-white/30">{label("Esc")}</span>
        </button>
      </div>

      {/* The line (or the choice), over the bottom bar. */}
      <div className="absolute inset-x-0 bottom-[3vh] flex justify-center px-6">
        <div key={key} className="fade-up flex w-[min(820px,100%)] gap-4 border border-white/10 bg-[#07090e]/92 p-5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]" onClick={(e) => e.stopPropagation()}>
          {!who.narrator && (who.portrait ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={who.portrait} alt="" className="h-20 w-20 shrink-0 rounded-sm border-2 object-cover object-top" style={{ borderColor: who.colour }} />
          ) : (
            <div className="grid h-20 w-20 shrink-0 place-items-center rounded-sm border-2 font-display text-3xl" style={{ borderColor: who.colour, color: who.colour }}>
              {who.name.slice(0, 1)}
            </div>
          ))}
          <div className="min-w-0 flex-1" onClick={advance}>
            {choice ? (
              <>
                <p className="text-sm text-white/60 italic">{choice.choice}</p>
                <div className="mt-3 flex flex-col gap-2">
                  {choice.options.map((o, i) => (
                    <button
                      key={i}
                      type="button"
                      data-pad={i === 0 ? "default" : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        matchActions.sceneNext(i);
                      }}
                      className="border border-[#e3c27a]/35 bg-[#e3c27a]/5 px-4 py-2.5 text-left text-[15px] text-white/90 transition hover:border-[#e3c27a] hover:bg-[#e3c27a]/12"
                    >
                      <span className="mr-3 font-display text-[#e3c27a]">{i + 1}</span>
                      {o.text}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                {!who.narrator && (
                  <p className="font-display text-xl tracking-wide" style={{ color: who.colour }}>{who.name}</p>
                )}
                <p className={`mt-1 min-h-[3.2em] text-[17px] leading-relaxed ${who.narrator ? "text-white/75 italic" : "text-white/92"}`}>
                  {text.slice(0, typed)}
                  {!done && <span className="opacity-0">{text.slice(typed)}</span>}
                </p>
                <p className={`mt-2 text-right text-[10px] tracking-[0.3em] text-white/35 uppercase transition-opacity ${done ? "opacity-100" : "opacity-0"}`}>
                  {pad ? label("Space") : "Click or Space"} ›
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
