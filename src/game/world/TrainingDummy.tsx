"use client";

import { useEffect, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { CapsuleCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { applyDamage, createHealth, isDefeated } from "../core/health";
import type { Health } from "../core/health";
import { registerTarget } from "../combat/targets";
import { rumble } from "../input/rumble";
import { turned } from "./shapes";

const MAX_HEALTH = 60;
const RESPAWN_MS = 3000;
const BAR_VISIBLE_MS = 3500;

type Props = { id: string; position: [number, number, number] };

// A straw dummy: takes hits, wobbles, topples when defeated, stands back up.
/** How far out a bar with rounded ends is, `t` of the way along: `round` is the share of its length each end takes. */
const rounded = (t: number, round: number) => Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, 1 - Math.min(t, 1 - t) / round), 2)));
/** Its parts: a post, a body and a head of straw bound round and round with rope, and a bar for arms. (Shared by every dummy, and kept.) */
const DUMMY = {
  post: turned(20, 8, (_, t) => ({ r: 0.10 - 0.02 * t, y: (t - 0.5) * 0.5 })),
  body: turned(44, 90, (a, t) => ({ r: (0.335 - 0.04 * t) * (0.25 + 0.75 * rounded(t, 0.09)) + 0.013 * Math.abs(Math.sin(t * Math.PI * 15 + a / 2)) * rounded(t, 0.05), y: (t - 0.5) * 0.95 })),
  head: turned(40, 60, (a, t) => { const e = Math.PI * t; return { r: Math.sin(e) * (0.215 + 0.008 * Math.abs(Math.sin(t * Math.PI * 9 + a / 2))), y: -0.22 * Math.cos(e) }; }),
  arms: turned(20, 30, (_, t) => ({ r: 0.07 * rounded(t, 0.06), y: (t - 0.5) * 1.1 })),
};

export function TrainingDummy({ id, position }: Props) {
  const root = useRef<THREE.Group>(null);
  const material = useRef<THREE.MeshStandardMaterial>(null);
  const [health, setHealth] = useState<Health>(() => createHealth(MAX_HEALTH));
  const [barVisible, setBarVisible] = useState(false);
  const barTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({
    health: createHealth(MAX_HEALTH) as Health,
    wobble: 0, // 0..1, decays
    flash: 0, // 0..1, decays
    dirX: 0, dirZ: 1,
    defeatedAt: 0,
    fall: 0, // 0 upright .. 1 toppled
  });

  useEffect(() => {
    const [x, y, z] = position;
    const unregister = registerTarget({
      id,
      center: () => ({ x, y: y + 1.1, z }),
      radius: 0.6,
      isAlive: () => !isDefeated(live.current.health),
      onHit: (damage, _point, from, info) => {
        if (info?.heavy ?? damage >= 12) rumble("land");
        const l = live.current;
        l.health = applyDamage(l.health, damage);
        l.wobble = 1; l.flash = 1;
        const len = Math.hypot(from.x, from.z) || 1;
        l.dirX = from.x / len; l.dirZ = from.z / len;
        if (isDefeated(l.health) && l.defeatedAt === 0) l.defeatedAt = gameNow();
        setHealth(l.health);
        setBarVisible(true);
        if (barTimer.current) clearTimeout(barTimer.current);
        barTimer.current = setTimeout(() => setBarVisible(false), BAR_VISIBLE_MS);
      },
    });
    return () => {
      unregister();
      if (barTimer.current) clearTimeout(barTimer.current);
    };
  }, [id, position]);

  useGameFrame((_, delta, time) => {
    const l = live.current;
    const g = root.current;
    if (!g) return;
    const now = gameNow();
    l.wobble = Math.max(0, l.wobble - delta * 2.2);
    l.flash = Math.max(0, l.flash - delta * 5);

    if (l.defeatedAt && now - l.defeatedAt > RESPAWN_MS) {
      l.health = createHealth(MAX_HEALTH); l.defeatedAt = 0; setHealth(l.health);
    }
    const targetFall = l.defeatedAt ? 1 : 0;
    l.fall += (targetFall - l.fall) * Math.min(1, delta * (targetFall ? 7 : 4));

    // Wobble away from the hit, topple along the hit direction.
    const wob = Math.sin(time * 28) * l.wobble * 0.16;
    const tilt = wob + l.fall * (Math.PI / 2 - 0.05);
    g.rotation.set(l.dirZ * tilt, 0, -l.dirX * tilt);

    if (material.current) material.current.emissiveIntensity = l.flash * 1.4;
  });

  const showBar = barVisible && !isDefeated(health);

  return (
    <RigidBody type="fixed" colliders={false} position={position}>
      <CapsuleCollider args={[0.55, 0.4]} position={[0, 0.95, 0]} />
      {/* Pivot at the feet so toppling looks right. */}
      <group ref={root}>
        <mesh geometry={DUMMY.post} position={[0, 0.25, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#6b4a2b" />
        </mesh>
        <mesh geometry={DUMMY.body} position={[0, 0.95, 0]} castShadow receiveShadow>
          <meshStandardMaterial ref={material} color="#c9a45c" emissive="#ff6a1a" emissiveIntensity={0} />
        </mesh>
        <mesh geometry={DUMMY.head} position={[0, 1.7, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#d8b872" />
        </mesh>
        <mesh geometry={DUMMY.arms} position={[0, 1.2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <meshStandardMaterial color="#6b4a2b" />
        </mesh>
        {showBar && (
          <Html position={[0, 2.2, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
            <div className="dummy-bar"><div style={{ width: `${(health.current / health.max) * 100}%` }} /></div>
          </Html>
        )}
      </group>
    </RigidBody>
  );
}
