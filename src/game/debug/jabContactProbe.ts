// Step 2A — Kael jab contact investigation (dev only).
// Samples fist / hit sphere / hurtbox during fire_jab. No combat changes.

export type JabVec = { x: number; y: number; z: number };

export type JabSample = {
  tMs: number;
  phase: "windup" | "active" | "recovery" | "other";
  fist: JabVec;
  hips: JabVec;
  hitCenter: JabVec;
  hitRadius: number;
  range: number;
  /** Horizontal distance from capsule centre to fist (aim-aligned). */
  fistReachAlongAim: number;
  /** Horizontal distance from capsule centre to hit sphere centre. */
  hitCenterAlongAim: number;
  /** Fist → hit-sphere centre distance. */
  fistToHitCenter: number;
  /** Fist → nearest target centre distance (if any). */
  fistToHurt: number | null;
  /** Hit sphere ↔ hurtbox surface gap (negative = overlapping). */
  hitToHurtGap: number | null;
  /** Fist ↔ hurtbox surface gap (negative = fist inside hurtbox). */
  fistToHurtGap: number | null;
  hurt: null | { id: string; center: JabVec; radius: number };
  muzzle: JabVec;
  limbBone: string | null;
};

export type JabImpactReport = {
  abilityId: string;
  windupMs: number;
  activeMs: number;
  range: number;
  hitRadius: number;
  limbBone: string | null;
  samples: JabSample[];
  atHit: JabSample | null;
  maxFistReachAlongAim: number;
  peakFistToHitCenter: number;
  atHitFistToHitCenter: number | null;
  atHitFistToHurtGap: number | null;
  atHitHitToHurtGap: number | null;
  fistVisuallyReachesHurtbox: boolean | null;
  elementalFromCorrectHand: boolean | null;
};

type Live = {
  enabled: boolean;
  recording: boolean;
  abilityId: string | null;
  startedAt: number;
  samples: JabSample[];
  last: JabSample | null;
  report: JabImpactReport | null;
};

const live: Live = {
  enabled: false,
  recording: false,
  abilityId: null,
  startedAt: 0,
  samples: [],
  last: null,
  report: null,
};

export function jabProbeLive(): Live {
  return live;
}

export function setJabProbeEnabled(on: boolean): void {
  live.enabled = on;
  if (!on) {
    live.recording = false;
    live.abilityId = null;
    live.samples = [];
    live.last = null;
  }
}

function dist(a: JabVec, b: JabVec): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function horiz(a: JabVec, b: JabVec): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Push one frame of measurements while fire_jab is playing (called from PlayerModel). */
export function sampleJabContact(input: {
  abilityId: string;
  windupMs: number;
  activeMs: number;
  range: number;
  hitRadius: number;
  limbBone: string | null;
  elapsedMs: number;
  fist: JabVec;
  hips: JabVec;
  body: JabVec;
  aimX: number;
  aimZ: number;
  muzzle: JabVec;
  hurt: null | { id: string; center: JabVec; radius: number };
}): void {
  if (!live.enabled) return;
  if (input.abilityId !== "fire_jab") return;

  if (!live.recording || live.abilityId !== input.abilityId) {
    live.recording = true;
    live.abilityId = input.abilityId;
    live.startedAt = performance.now() - input.elapsedMs;
    live.samples = [];
    live.report = null;
  }

  const phase: JabSample["phase"] =
    input.elapsedMs < input.windupMs
      ? "windup"
      : input.elapsedMs < input.windupMs + input.activeMs
        ? "active"
        : "recovery";

  const aimLen = Math.hypot(input.aimX, input.aimZ) || 1;
  const ax = input.aimX / aimLen;
  const az = input.aimZ / aimLen;
  const hitCenter: JabVec = {
    x: input.body.x + ax * input.range * 0.55,
    y: input.body.y + 0.1,
    z: input.body.z + az * input.range * 0.55,
  };

  const fistReachAlongAim =
    (input.fist.x - input.body.x) * ax + (input.fist.z - input.body.z) * az;
  const hitCenterAlongAim = input.range * 0.55;
  const fistToHitCenter = dist(input.fist, hitCenter);

  let fistToHurt: number | null = null;
  let hitToHurtGap: number | null = null;
  let fistToHurtGap: number | null = null;
  if (input.hurt) {
    fistToHurt = dist(input.fist, input.hurt.center);
    hitToHurtGap = dist(hitCenter, input.hurt.center) - input.hitRadius - input.hurt.radius;
    fistToHurtGap = fistToHurt - input.hurt.radius;
  }

  const sample: JabSample = {
    tMs: +input.elapsedMs.toFixed(1),
    phase,
    fist: { ...input.fist },
    hips: { ...input.hips },
    hitCenter,
    hitRadius: input.hitRadius,
    range: input.range,
    fistReachAlongAim: +fistReachAlongAim.toFixed(4),
    hitCenterAlongAim: +hitCenterAlongAim.toFixed(4),
    fistToHitCenter: +fistToHitCenter.toFixed(4),
    fistToHurt: fistToHurt == null ? null : +fistToHurt.toFixed(4),
    hitToHurtGap: hitToHurtGap == null ? null : +hitToHurtGap.toFixed(4),
    fistToHurtGap: fistToHurtGap == null ? null : +fistToHurtGap.toFixed(4),
    hurt: input.hurt
      ? { id: input.hurt.id, center: { ...input.hurt.center }, radius: input.hurt.radius }
      : null,
    muzzle: { ...input.muzzle },
    limbBone: input.limbBone,
  };

  live.last = sample;
  // Keep density manageable (~every ~16ms worth, or every active-window sample).
  const lastT = live.samples.at(-1)?.tMs ?? -999;
  if (input.elapsedMs - lastT >= 14 || phase === "active") {
    live.samples.push(sample);
  }

  // Freeze report once we leave the active window (first recovery sample).
  if (phase === "recovery" && live.samples.some((s) => s.phase === "active") && !live.report) {
    live.report = buildReport(input.abilityId, input.windupMs, input.activeMs, input.range, input.hitRadius, input.limbBone, live.samples);
    live.recording = false;
  }
}

function buildReport(
  abilityId: string,
  windupMs: number,
  activeMs: number,
  range: number,
  hitRadius: number,
  limbBone: string | null,
  samples: JabSample[],
): JabImpactReport {
  const atHit =
    samples.find((s) => s.phase === "active")
    ?? samples.reduce<JabSample | null>((best, s) => {
      if (!best || Math.abs(s.tMs - windupMs) < Math.abs(best.tMs - windupMs)) return s;
      return best;
    }, null);

  const maxFistReachAlongAim = samples.reduce((m, s) => Math.max(m, s.fistReachAlongAim), 0);
  const peakFistToHitCenter = samples.reduce((m, s) => Math.max(m, s.fistToHitCenter), 0);

  let elementalFromCorrectHand: boolean | null = null;
  if (atHit && limbBone) {
    elementalFromCorrectHand = dist(atHit.muzzle, atHit.fist) < 0.08;
  }

  return {
    abilityId,
    windupMs,
    activeMs,
    range,
    hitRadius,
    limbBone,
    samples: [...samples],
    atHit,
    maxFistReachAlongAim: +maxFistReachAlongAim.toFixed(4),
    peakFistToHitCenter: +peakFistToHitCenter.toFixed(4),
    atHitFistToHitCenter: atHit ? atHit.fistToHitCenter : null,
    atHitFistToHurtGap: atHit?.fistToHurtGap ?? null,
    atHitHitToHurtGap: atHit?.hitToHurtGap ?? null,
    fistVisuallyReachesHurtbox:
      atHit?.fistToHurtGap == null ? null : atHit.fistToHurtGap <= 0.02,
    elementalFromCorrectHand,
  };
}

export function installJabProbeWindow(): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as {
    __jabProbe?: {
      enable: () => void;
      disable: () => void;
      report: () => JabImpactReport | null;
      last: () => JabSample | null;
      live: () => Live;
    };
  };
  w.__jabProbe = {
    enable: () => setJabProbeEnabled(true),
    disable: () => setJabProbeEnabled(false),
    report: () => live.report,
    last: () => live.last,
    live: () => live,
  };
}
