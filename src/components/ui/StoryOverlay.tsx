"use client";

// A story scene, over the arena: letterbox bars, the speaker's portrait and name,
// the line typing out, and the answers when the player has a choice. Click,
// Space or Enter: finish the line, then the next one. Esc or Skip: the rest of
// the scene. 1, 2, 3: an answer. (The camera and the fighters' bows and poses
// are played in the arena itself: see camera/ThirdPersonCamera and PlayerModel.)

import { useEffect, useRef, useState } from "react";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { useDevice } from "@/game/input/device";
import { Glyph } from "./Glyph";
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
    <div className="absolute inset-0 z-30 text-white select-none" onClick={advance}>
      {/* Letterbox. */}
      <div className="letterbox-in absolute inset-x-0 top-0 h-[11vh] bg-black" />
      <div className="letterbox-in absolute inset-x-0 bottom-0 h-[11vh] bg-black" />

      {/* Where we are, and the way out. */}
      <div className="absolute inset-x-0 top-0 flex h-[11vh] items-center justify-between px-8">
        <p className="font-ui text-xl font-semibold text-[#f1d89a]">
          {chapter ? `Chapter ${chapter.number}` : "Story"}
          {fight ? `: ${fight.title}` : ""}
        </p>
        <button
          type="button"
          data-pad="skip"
          onClick={(e) => {
            e.stopPropagation();
            matchActions.sceneSkip();
          }}
          className="flex items-center gap-2 font-ui text-lg font-semibold text-white/75 hover:text-white"
        >
          <Glyph control="Esc" /> Skip scene
        </button>
      </div>

      {/* The line (or the choice), over the bottom bar. */}
      <div className={`absolute inset-x-0 flex justify-center px-6 ${choice ? "bottom-[4.4rem]" : "bottom-[3vh]"}`}>
        <div key={key} className="fade-up flex w-[min(60rem,100%)] items-stretch gap-6 border-t-[0.2rem] bg-[#07090e]/94 p-6" style={{ borderColor: who.colour }} onClick={(e) => e.stopPropagation()}>
          {!who.narrator && (who.portrait ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={who.portrait} alt="" className="h-36 w-28 shrink-0 border-2 object-cover object-top" style={{ borderColor: who.colour }} />
          ) : (
            <div className="grid h-36 w-28 shrink-0 place-items-center border-2 font-display text-5xl" style={{ borderColor: who.colour, color: who.colour }}>
              {who.name.slice(0, 1)}
            </div>
          ))}
          <div className="min-w-0 flex-1" onClick={advance}>
            {choice ? (
              <>
                <p className="font-display text-2xl leading-snug">{choice.choice}</p>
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
                      className="border border-[#e3c27a]/35 bg-[#e3c27a]/5 px-5 py-3 text-left font-ui text-xl leading-snug font-medium text-white transition hover:border-[#e3c27a] hover:bg-[#e3c27a]/12"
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
                  <p className="font-display text-3xl leading-tight font-bold" style={{ color: who.colour }}>{who.name}</p>
                )}
                <p className={`mt-1 min-h-[3.2em] font-display text-2xl leading-normal ${who.narrator ? "text-white/85 italic" : "text-white"}`}>
                  {text.slice(0, typed)}
                  {!done && <span className="opacity-0">{text.slice(typed)}</span>}
                </p>
                <p className={`mt-2 flex items-center justify-end gap-2 font-ui text-lg font-semibold text-white/75 transition-opacity ${done ? "opacity-100" : "opacity-0"}`}>
                  {!pad && <Glyph control="Left click" />}<Glyph control="Space" /> Next
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
