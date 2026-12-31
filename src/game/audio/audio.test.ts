import { describe, expect, it } from "vitest";
import type { Cue, CueKind } from "../combat/cues";
import { ELEMENT_IDS, blow, cue } from "./audio.fixtures";
import { MIX, PACE, dB, heardFrom, paceOf, sliderGain } from "./audio";
import { pick } from "./bank";
import { CEILING, RATE, loudness } from "./dsp";
import { BLOW, CUES, createHush, heardOfHit, heardOfLanding, heardOfStep, heardOfWork } from "./fightSounds";
import type { Working } from "./fightSounds";
import { RECIPES, SOUND_NAMES, SWING_PEAK, renderTake } from "./recipes";
import { SCAPES, renderBed, renderRoom } from "./scapes";
import type { ArenaId } from "../world/arenas";

const peakOf = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const names = (h: { layers: { name: string }[] }) => h.layers.map((l) => l.name);

describe("the sounds", () => {
  // (one test to a sound: each is quick, however busy the computer)
  it.each(SOUND_NAMES)("test_render_%s_is_clean_as_loud_as_it_says_and_ends_in_silence", (name) => {
    const x = renderTake(name, 0);
    expect(x.every(Number.isFinite)).toBe(true);
    expect(peakOf(x)).toBeLessThanOrEqual(CEILING + 1e-3);
    expect(Math.abs(loudness(x) - RECIPES[name].loud)).toBeLessThan(1.6);
    if (!RECIPES[name].round) expect(Math.abs(x[x.length - 1])).toBeLessThan(0.002); // (what goes round has no end)
  });

  it("test_render_a_take_is_always_the_same_and_no_two_takes_are", () => {
    expect(renderTake("hit-light", 1)).toEqual(renderTake("hit-light", 1));
    expect(renderTake("hit-light", 1)).not.toEqual(renderTake("hit-light", 2));
  });

  it("test_render_what_goes_round_joins_without_a_click", () => {
    for (const el of ELEMENT_IDS) {
      const x = renderTake(`keep-${el}`, 0);
      let step = 0;
      for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
      expect(Math.abs(x[0] - x[x.length - 1]), el).toBeLessThanOrEqual(step);
    }
  });

  it("test_render_a_swing_is_loudest_when_the_blow_is_due", () => {
    for (const [name, due] of [["swing-light", SWING_PEAK.light], ["swing-heavy", SWING_PEAK.heavy]] as const) {
      const x = renderTake(name, 0), by = Math.round(0.02 * RATE);
      let best = 0, at = 0;
      for (let i = 0; i + by < x.length; i += by / 4) {
        let sum = 0;
        for (let j = i; j < i + by; j++) sum += x[j] * x[j];
        if (sum > best) { best = sum; at = (i + by / 2) / RATE; }
      }
      expect(Math.abs(at - due), name).toBeLessThan(0.04);
    }
  });

  it("test_scapes_every_arena_has_a_bed_and_an_echo", () => {
    for (const id of Object.keys(SCAPES) as ArenaId[]) {
      const room = renderRoom(SCAPES[id].room, 0);
      expect(room.reduce((s, v) => s + v * v, 0), id).toBeCloseTo(1, 2); // (as loud whatever its length)
    }
    const bed = renderBed("ring", 0);
    expect(bed.every(Number.isFinite)).toBe(true);
    expect(renderBed("ring", 1)).not.toEqual(bed); // (two sides that differ)
  });
});

describe("the desk", () => {
  it("test_slider_at_nothing_is_silence", () => {
    expect(sliderGain(0)).toBe(0);
    expect(sliderGain(1)).toBe(1);
    expect(sliderGain(0.5)).toBe(0.25);
  });

  it("test_heard_from_falls_away_and_leans_to_its_side", () => {
    const ear = { x: 0, z: 0, rightX: 1, rightZ: 0 };
    expect(heardFrom(ear, null)).toEqual({ gain: 1, pan: 0, dull: 0 });
    expect(heardFrom(ear, { x: 0, z: -MIX.near }).gain).toBe(1);
    expect(heardFrom(ear, { x: 0, z: -(MIX.near + MIX.half) }).gain).toBeCloseTo(0.5);
    expect(heardFrom(ear, { x: 5, z: 0 }).pan).toBeGreaterThan(0.5);
    expect(heardFrom(ear, { x: -5, z: 0 }).pan).toBeLessThan(-0.5);
    expect(heardFrom(ear, { x: 0, z: 30 }).dull).toBeGreaterThan(0);
  });

  it("test_pace_slow_motion_closes_and_slows_the_world", () => {
    expect(paceOf(1).cut).toBeCloseTo(PACE.open);
    expect(paceOf(1).speed).toBe(1);
    expect(paceOf(0.2).cut).toBeLessThan(4000);
    expect(paceOf(0.02).cut).toBeLessThan(paceOf(0.2).cut);
    expect(paceOf(0).speed).toBe(PACE.slowest);
  });

  it("test_pick_never_the_one_just_played", () => {
    for (let last = 0; last < 4; last++) for (let k = 0; k < 1; k += 0.05) {
      const i = pick(4, last, k);
      expect(i).not.toBe(last);
      expect(i >= 0 && i < 4).toBe(true);
    }
    expect(pick(1, 0, 0.9)).toBe(0);
  });
});

describe("what a fight sounds like", () => {
  it("test_hit_is_its_weight_and_its_element", () => {
    for (const element of ELEMENT_IDS) {
      expect(names(heardOfHit(blow({ element }), null))).toEqual(["hit-light", `hit-${element}`]);
      expect(names(heardOfHit(blow({ element, heavy: true }), null))).toEqual(["hit-heavy", `hit-${element}`]);
      expect(names(heardOfHit(blow({ element, heavy: true }), "down"))).toContain("hit-down");
    }
  });

  it("test_hit_only_a_hard_one_pushes_the_music_down", () => {
    expect(heardOfHit(blow({}), null).dip).toBeUndefined();
    expect(heardOfHit(blow({ heavy: true }), null).dip).toEqual(BLOW.dip.heavy);
    expect(heardOfHit(blow({ heavy: true }), "down").dip![0]).toBeGreaterThan(BLOW.dip.heavy[0]);
  });

  it("test_hit_on_a_guard_is_not_heard_as_a_blow_that_landed", () => {
    for (const label of ["Blocked", "Armour", "Parry!", "Guard break!", "Missed"]) expect(names(heardOfHit(blow({ damage: 0, label }), null))).not.toContain("hit-light");
    expect(heardOfHit(blow({ damage: 0, label: "Missed" }), null).layers).toEqual([]);
  });

  it("test_hit_the_last_of_a_round_is_louder_than_any_other", () => {
    const loudest = (h: ReturnType<typeof heardOfHit>) => Math.max(...h.layers.map((l) => RECIPES[l.name].loud + 20 * Math.log10(l.gain ?? 1)));
    expect(loudest(heardOfHit(blow({}), "out"))).toBeGreaterThan(loudest(heardOfHit(blow({ heavy: true, damage: 40 }), "down")));
  });

  it("test_hit_burning_is_a_sizzle", () => {
    expect(names(heardOfHit(blow({ damage: BLOW.tick }), null))).toEqual(["burn"]);
  });

  it("test_cues_every_effect_names_sounds_there_are", () => {
    for (const kind of Object.keys(CUES) as CueKind[]) for (const element of ELEMENT_IDS) for (const size of [0.3, 1, 3, 7]) for (const ice of [false, true]) {
      for (const l of CUES[kind].sound(cue({ kind, element, size, ice }))) expect(SOUND_NAMES, kind).toContain(l.name);
    }
  });

  it("test_cues_a_ring_of_stones_is_one_sound", () => {
    const h = createHush();
    const heard = Array.from({ length: 10 }, (_, i) => h.hear(cue({ kind: "stone", at: 1000 + i })).layers.length);
    expect(heard.reduce((a, b) => a + b)).toBe(1);
    expect(h.hear(cue({ kind: "stone", at: 1000 + CUES.stone.every + 1 })).layers).toHaveLength(1);
  });

  it("test_cues_what_comes_with_a_big_move_is_part_of_it", () => {
    const h = createHush();
    expect(names(h.hear(cue({ kind: "tide", ice: true, at: 0 })))).toEqual(["tide", "tide-freeze", "tide-break"]);
    expect(h.hear(cue({ kind: "ice", at: 10 })).layers).toEqual([]);
    expect(h.hear(cue({ kind: "shatter", at: 1050 })).layers).toEqual([]);
    expect(h.hear(cue({ kind: "ice", at: 3000 })).layers).toHaveLength(1);
  });

  it("test_cues_an_effect_that_makes_no_sound_does_not_silence_the_next", () => {
    const h = createHush();
    expect(h.hear(cue({ kind: "gust", size: 0.5, at: 0 } as Partial<Cue>)).layers).toEqual([]);
    expect(h.hear(cue({ kind: "gust", size: 6, at: 5 })).layers).toHaveLength(1);
  });

  it("test_work_a_fuller_charge_is_louder_and_higher", () => {
    const idle: Working = { charge: 0, bend: 0, shield: false, armour: false, flying: false, braking: false, riding: false, imbued: false, spout: false };
    expect(heardOfWork(idle).level).toBe(0);
    const half = heardOfWork({ ...idle, charge: 0.5 }), full = heardOfWork({ ...idle, charge: 1 });
    expect(full.level).toBeGreaterThan(half.level);
    expect(full.pitch).toBeGreaterThan(half.pitch);
    expect(heardOfWork({ ...idle, shield: true, imbued: true })).toEqual(heardOfWork({ ...idle, shield: true })); // (the loudest is heard)
  });

  it("test_steps_and_landings_are_as_hard_as_they_look", () => {
    expect(heardOfStep(1, 1).gain).toBeGreaterThan(heardOfStep(0.2, 1).gain);
    expect(heardOfStep(1, 1.3).pitch).toBeLessThan(1);
    expect(heardOfLanding(12)).toBeGreaterThan(heardOfLanding(5));
    expect(dB(-6)).toBeCloseTo(0.501, 2);
  });
});
