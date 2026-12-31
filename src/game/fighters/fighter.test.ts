import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PARRY, SPECIAL_HOLD, startParry } from "../combat/combatState";
import { resolveKit } from "../core/kit";
import { CHARACTERS } from "../data/characters";
import { STYLES } from "../data/styles";
import { bindFighter, createFighter, hitFighter } from "./fighter";

const kit = resolveKit(CHARACTERS.kael, STYLES);
const make = (id: string, remote = false) =>
  createFighter({ id, human: !remote, remote, kit, spawn: [0, 1, 0], spawnYaw: 0, startMeter: 0 });
const from = { x: 0, y: 0, z: 1 };

describe("parry", () => {
  it("blocks a strike, charges the meter and stuns the attacker", () => {
    const victim = make("v");
    const attacker = make("a");
    const now = performance.now();
    expect(startParry(victim.combat, now)).toBe(true);
    bindFighter(attacker); // the attacker's frame is the one landing the hit
    expect(hitFighter(victim, 20, from, { melee: true })).toBe(false);
    expect(victim.health.current).toBe(victim.health.max);
    expect(victim.combat.special).toBeGreaterThan(0);
    expect(attacker.combat.hitUntil).toBeGreaterThan(now + PARRY.STUN_MS - 50);
  });

  it("blocks a shot without stunning the shooter", () => {
    const victim = make("v");
    const attacker = make("a");
    startParry(victim.combat, performance.now());
    bindFighter(attacker);
    expect(hitFighter(victim, 10, from, { melee: false })).toBe(false);
    expect(attacker.combat.hitUntil).toBe(0);
  });

  it("sends a parried shot back at its thrower, owned by the parrier", () => {
    const victim = make("v");
    const attacker = make("a");
    startParry(victim.combat, performance.now());
    bindFighter(attacker);
    const shot = {
      alive: true, x: 0, y: 1, z: 1, vx: 0, vy: 0, vz: -20, bornAt: 0, radius: 0.3, lifetimeMs: 800,
      damage: 10, homing: false, ice: false, freezeMs: 0, snake: false, rock: false, elem: 0, owner: "a",
      dragon: false, blade: false, push: 0, lift: 0, floors: false, plane: new THREE.Vector3(0, 1, 0),
    };
    hitFighter(victim, 10, { x: 0, y: 0, z: -1 }, { shot });
    expect(shot.owner).toBe("v");
    expect(shot.vz).toBeGreaterThan(0); // flying back the way it came
    expect(shot.homing).toBe(true);
    expect(shot.damage).toBeGreaterThan(10);
  });

  it("does nothing once the window has passed: the hit lands", () => {
    const victim = make("v");
    bindFighter(make("a"));
    victim.combat.parryUntil = performance.now() - 1; // too late
    expect(hitFighter(victim, 20, from, { melee: true })).toBe(true);
    expect(victim.health.current).toBe(victim.health.max - 20);
  });

  it("cannot be spammed, and not while staggered", () => {
    const c = make("v").combat;
    const now = performance.now();
    expect(startParry(c, now)).toBe(true);
    expect(startParry(c, now + 100)).toBe(false); // still on cooldown
    expect(startParry(c, now + PARRY.COOLDOWN_MS + 1)).toBe(true);
    const d = make("w").combat;
    d.hitUntil = now + 500;
    expect(startParry(d, now)).toBe(false);
  });
});

describe("online", () => {
  it("a hit on the other player's fighter shows but its health comes from their game", () => {
    const remote = make("r", true);
    bindFighter(make("me"));
    expect(hitFighter(remote, 25, from, { melee: true })).toBe(true);
    expect(remote.health.current).toBe(remote.health.max);
  });
});

describe("blocking", () => {
  // The victim faces +Z (bodyYaw 0); a blow from the front travels toward -Z.
  const fromFront = { x: 0, y: 0, z: -1 };
  const fromBehind = { x: 0, y: 0, z: 1 };

  it("a plain guard takes most of a strike from the front", () => {
    const v = make("v");
    bindFighter(make("a"));
    v.combat.guardMode = "guard";
    expect(hitFighter(v, 20, fromFront, { melee: true })).toBe(true);
    expect(v.health.current).toBe(v.health.max - 4); // 20% gets through
    expect(v.combat.guard).toBeLessThan(1);
    expect(v.combat.hitUntil).toBe(0); // no stagger
  });

  it("does nothing against a blow from behind", () => {
    const v = make("v");
    bindFighter(make("a"));
    v.combat.guardMode = "guard";
    hitFighter(v, 20, fromBehind, { melee: true });
    expect(v.health.current).toBe(v.health.max - 20);
  });

  it("an element shield takes all of it, shots included", () => {
    const v = make("v");
    bindFighter(make("a"));
    v.combat.guardMode = "element";
    hitFighter(v, 30, fromFront, { melee: false });
    expect(v.health.current).toBe(v.health.max);
  });

  it("breaks when the guard meter runs out, leaving the fighter stunned", () => {
    const v = make("v");
    bindFighter(make("a"));
    v.combat.guardMode = "guard";
    v.combat.guard = 0.05;
    hitFighter(v, 30, fromFront, { melee: true });
    expect(v.combat.guardMode).toBe("none");
    expect(v.combat.hitUntil).toBeGreaterThan(performance.now() + 900);
  });

  it("stone armour (earth) takes a share of a blow from any side, without a flinch, and wears", () => {
    const v = make("v");
    bindFighter(make("a"));
    v.combat.guardMode = "armor";
    v.combat.guard = 1;
    expect(hitFighter(v, 20, fromBehind, { melee: true })).toBe(true);
    expect(v.health.current).toBe(v.health.max - 8); // 40% gets through, even from behind
    expect(v.combat.hitUntil).toBe(0); // no stagger: he fights on
    expect(v.combat.guard).toBeLessThan(1);
    expect(v.combat.guardMode).toBe("armor");
  });

  it("stone armour shatters when it is worn through, leaving him reeling", () => {
    const v = make("v");
    bindFighter(make("a"));
    v.combat.guardMode = "armor";
    v.combat.guard = 0.05;
    hitFighter(v, 30, fromFront, { melee: true });
    expect(v.combat.guardMode).toBe("none");
    expect(v.combat.armorBrokenAt).toBeGreaterThan(0);
    expect(v.combat.hitUntil).toBeGreaterThan(performance.now() + 500);
  });

  it("a guard-breaking blow (a full kime) breaks a full guard in one hit", () => {
    const v = make("v");
    bindFighter(make("a"));
    v.combat.guardMode = "guard";
    v.combat.guard = 1;
    hitFighter(v, 12, fromFront, { melee: true, guardBreak: true });
    expect(v.combat.guard).toBe(0);
    expect(v.combat.guardMode).toBe("none");
    expect(v.combat.hitUntil).toBeGreaterThan(performance.now() + 900);
  });
});

describe("caught in a special", () => {
  const fromFront = { x: 0, y: 0, z: -1 };
  /** An attacker in the middle of its special (E). */
  const specialAttacker = () => {
    const a = make("a");
    a.combat.actionId = kit.slots.special!.id;
    bindFighter(a);
    return a;
  };
  /** Clear the moment of safety after a hit, so the next one in the test can land. */
  const nextHit = (v: ReturnType<typeof make>) => { v.combat.invulnerableUntil = 0; };

  it("holds whoever it lands on, reeling, for as long as it runs", () => {
    const v = make("v");
    specialAttacker();
    const now = performance.now();
    expect(hitFighter(v, 10, fromFront, { melee: true })).toBe(true);
    expect(v.combat.heldBy).toBe("a");
    expect(v.combat.hitUntil).toBeGreaterThanOrEqual(now + SPECIAL_HOLD.AFTER_HIT_MS - 5);
  });

  it("once caught, the guard does nothing: every hit lands in full", () => {
    const v = make("v");
    specialAttacker();
    hitFighter(v, 10, fromFront, { melee: true });
    nextHit(v);
    v.combat.guardMode = "guard"; // too late
    hitFighter(v, 10, fromFront, { melee: true });
    expect(v.health.current).toBe(v.health.max - 20);
  });

  it("once caught, a parry does nothing", () => {
    const v = make("v");
    const a = specialAttacker();
    hitFighter(v, 10, fromFront, { melee: true });
    nextHit(v);
    v.combat.parryUntil = performance.now() + 200;
    expect(hitFighter(v, 10, fromFront, { melee: true })).toBe(true);
    expect(a.combat.hitUntil).toBe(0); // the attacker is not stunned
  });

  it("can still be blocked before it connects", () => {
    const v = make("v");
    specialAttacker();
    v.combat.guardMode = "guard";
    hitFighter(v, 10, fromFront, { melee: true });
    expect(v.combat.heldBy).toBeNull();
  });

  it("a tornado or a wave that outlives its move holds too, and ordinary hits never do", () => {
    const v = make("v");
    bindFighter(make("a")); // not in a special any more
    hitFighter(v, 5, fromFront, { melee: true });
    expect(v.combat.heldBy).toBeNull();
    nextHit(v);
    hitFighter(v, 5, fromFront, { special: true, lift: 7 });
    expect(v.combat.heldBy).toBe("a");
  });

  it("its hits never end in a knockdown part-way through: it plays out in full", () => {
    const v = make("v");
    specialAttacker();
    for (let i = 0; i < 12; i++) {
      nextHit(v);
      hitFighter(v, 1, fromFront, { melee: true });
    }
    expect(v.combat.knockedDownAt).toBeLessThan(0);
  });
});

describe("what a blow does to its victim", () => {
  const fromFront = { x: 0, y: 0, z: -1 }; // travelling toward -Z, into a victim facing +Z

  it("a sweep floors them at once, however short the combo before it", () => {
    const v = make("v");
    bindFighter(make("a"));
    hitFighter(v, 12, fromFront, { melee: true, floors: true });
    expect(v.combat.knockedDownAt).toBeGreaterThan(0);
  });

  it("a whip pulls them in, toward the one who struck", () => {
    const v = make("v");
    bindFighter(make("a"));
    hitFighter(v, 9, fromFront, { melee: true, push: -8 });
    expect(v.combat.knockDirZ).toBeGreaterThan(0); // back the way the blow came
    expect(v.combat.knockSpeed).toBeGreaterThanOrEqual(8);
  });

  it("a push carries them further than a plain heavy blow", () => {
    const v = make("v");
    bindFighter(make("a"));
    hitFighter(v, 14, fromFront, { melee: true, push: 15 });
    expect(v.combat.knockDirZ).toBeLessThan(0);
    expect(v.combat.knockSpeed).toBeGreaterThanOrEqual(15);
  });

  it("a launcher throws them up, and a slam drives them down", () => {
    const v = make("v");
    bindFighter(make("a"));
    hitFighter(v, 13, fromFront, { melee: true, lift: 9 });
    expect(v.combat.launchVy).toBe(9);
    v.combat.invulnerableUntil = 0;
    v.combat.launchVy = 0;
    hitFighter(v, 20, fromFront, { special: true, lift: -30, floors: true });
    expect(v.combat.launchVy).toBe(-30);
    expect(v.combat.knockedDownAt).toBeGreaterThan(0);
  });
});
