"use client";

import { useEffect, useState } from "react";
import { Html } from "@react-three/drei";
import { useMoment } from "../camera/moments";
import { onHit } from "./events";

type Item = { id: number; x: number; y: number; z: number; damage: number; heavy: boolean; label?: string };
let nextId = 1;

// Damage numbers are HTML (crisp text, easy styling). Fine for a few at a
// time; switch to sprites if many players fight at once.
export function DamageNumbers() {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const off = onHit((e) => {
      const id = nextId++;
      const jitter = (Math.random() - 0.5) * 0.4;
      setItems((list) => [...list.slice(-11), { id, x: e.point.x + jitter, y: e.point.y + 0.5, z: e.point.z, damage: e.damage, heavy: e.heavy, label: e.label }]);
      timers.push(setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), 900));
    });
    return () => { off(); timers.forEach(clearTimeout); };
  }, []);

  if (useMoment()) return null; // (a knockout or an ultimate has the screen)
  return (
    <>
      {items.map((i) => (
        <Html key={i.id} position={[i.x, i.y, i.z]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
          <div className={`damage-number ${i.heavy ? "damage-number-heavy" : ""} ${i.label ? "damage-number-label" : ""}`}>{i.label ?? Math.round(i.damage)}</div>
        </Html>
      ))}
    </>
  );
}
