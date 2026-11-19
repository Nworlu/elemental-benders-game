import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildKit } from "../data/kitStore";
import { ROSTER } from "../match/roster";
import { ARENAS } from "../world/arenas";
import { CAST, CHAPTERS, flagsOf, isChoice, visibleBeats } from "./chapters";
import type { Beat } from "./chapters";
import { EMOTES } from "./emotes";
import { registerSevered, SEVERED, SEVERED_CAST } from "./severed";

const publicDir = path.resolve(import.meta.dirname, "../../../public");
const heroIds = new Set(ROSTER.map((r) => r.id));

describe("the story", () => {
  registerSevered();

  it("plays every chapter as a hero on the roster, with a title to earn", () => {
    for (const c of CHAPTERS) {
      // (a chapter whose hero is still being made shows them from its preview)
      if (c.comingSoon) expect(c.preview, c.id).toBeDefined();
      else expect(heroIds.has(c.hero), c.id).toBe(true);
      if (c.preview) expect(existsSync(path.join(publicDir, c.preview.portrait)), c.preview.portrait).toBe(true);
      expect(c.reward.title.length).toBeGreaterThan(0);
      if (!c.comingSoon) expect(c.fights.length, c.id).toBeGreaterThanOrEqual(4);
    }
  });

  it("fights opponents that exist, in arenas that exist, each ending in a scene", () => {
    for (const c of CHAPTERS) for (const f of c.fights) {
      expect(heroIds.has(f.opponent) || f.opponent in SEVERED, `${f.id}: ${f.opponent}`).toBe(true);
      expect(ARENAS.some((a) => a.id === f.arena), f.arena).toBe(true);
      expect(f.intro.length, f.id).toBeGreaterThan(0);
      expect(f.outro.length, f.id).toBeGreaterThan(0);
    }
  });

  it("gives every line a speaker the game knows, and every act a clip", () => {
    const known = (who: string) => who === "narrator" || who === "hero" || who === "foe" || heroIds.has(who) || who in CAST;
    const lines = (beats: readonly Beat[]): Beat[] => beats.flatMap((b) => (isChoice(b) ? b.options.flatMap((o) => lines(o.reply ?? [])) : [b]));
    for (const c of CHAPTERS) for (const f of c.fights) {
      const all = [...f.intro, ...f.outro, ...(f.twists ?? []).flatMap((t) => (t.kind === "rage" || t.kind === "interrupt" ? t.beats : []))];
      for (const b of lines(all)) {
        if (isChoice(b)) continue;
        expect(known(b.who), `${f.id}: ${b.who}`).toBe(true);
        for (const e of [b.hero, b.foe]) if (e) expect(EMOTES[e], `${f.id}: ${e}`).toBeDefined();
      }
    }
    for (const c of Object.values(CAST)) if (c.portrait) expect(existsSync(path.join(publicDir, c.portrait)), c.portrait).toBe(true);
    for (const cast of Object.values(SEVERED_CAST)) expect(CAST[cast]).toBeDefined();
  });

  it("only conditions a line on a choice made earlier in the chapter, by an answer it has", () => {
    for (const c of CHAPTERS) {
      const choices = new Map<string, number>();
      for (const f of c.fights) {
        const all = [...f.intro, ...(f.twists ?? []).flatMap((t) => (t.kind === "rage" || t.kind === "interrupt" ? t.beats : [])), ...f.outro];
        for (const b of all) {
          if (isChoice(b)) { choices.set(b.flag, b.options.length); continue; }
          if (!b.when) continue;
          const n = choices.get(b.when.flag);
          expect(n, `${f.id}: ${b.when.flag}`).toBeDefined();
          expect(b.when.is).toBeGreaterThanOrEqual(1);
          expect(b.when.is).toBeLessThanOrEqual(n!);
        }
      }
    }
  });

  it("shows the lines for the answer given, and reads the answers back from saved progress", () => {
    const beats: Beat[] = [
      { who: "hero", text: "always" },
      { who: "hero", text: "one", when: { flag: "f", is: 1 } },
      { who: "hero", text: "two", when: { flag: "f", is: 2 } },
    ];
    expect(visibleBeats(beats, { f: 2 }).map((b) => (isChoice(b) ? "" : b.text))).toEqual(["always", "two"]);
    expect(visibleBeats(beats, {}).map((b) => (isChoice(b) ? "" : b.text))).toEqual(["always"]);
    expect(flagsOf({ s1: 3, "flag:kenzo-why": 2 })).toEqual({ "kenzo-why": 2 });
  });

  it("builds every one of the Severed into a valid fighter", () => {
    for (const c of Object.values(SEVERED)) {
      const r = buildKit({ id: c.id, name: c.name, element: c.element, style: c.style });
      expect(r.ok, c.id).toBe(true);
    }
    expect(readFileSync(path.join(publicDir, "portraits/severed.svg"), "utf8")).toContain("<svg");
  });
});
