"use client";

import { useEffect, useMemo } from "react";
import { allFighters } from "../fighters/fighter";
import { useQuality } from "../graphics";
import { PLAYER } from "../player/playerConfig";
import { useGameFrame } from "../useGameFrame";
import type { ArenaDef } from "./arenas";
import { VolumetricFog } from "./volumetricFog";

/** The mist that lies in the arena, on high graphics (it needs the depth of the picture, which PostEffects keeps). */
export function ArenaMist({ def }: { def: ArenaDef }) {
  return useQuality() === "high" ? <Mist def={def} /> : null;
}

function Mist({ def }: { def: ArenaDef }) {
  const fog = useMemo(() => new VolumetricFog(def), [def]);
  useEffect(() => () => fog.dispose(), [fog]);
  useGameFrame((_, delta, time) => fog.tick(time, delta, allFighters().map(feetOf)));
  return <primitive object={fog.veil} />;
}

/** Where a fighter's feet are. */
function feetOf(fighter: ReturnType<typeof allFighters>[number]): { x: number; y: number; z: number } | undefined {
  const p = fighter.body.current?.translation();
  return p && { x: p.x, y: p.y - PLAYER.halfHeight - PLAYER.radius, z: p.z };
}
