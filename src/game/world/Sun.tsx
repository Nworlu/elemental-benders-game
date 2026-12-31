"use client";

import { useEffect, useMemo } from "react";
import { SunLight } from "three/addons/lights/SunLight.js";
import { useQuality } from "../graphics";
import type { ArenaDef } from "./arenas";
import { FightSunShadow, SUN_SHADOW } from "./sunShadow";

/** The arena's sun, and the shadows it casts. */
export function Sun({ sun }: { sun: ArenaDef["sun"] }) {
  const mapSize = SUN_SHADOW.mapSize[useQuality()];
  const light = useMemo(() => {
    const l = new SunLight(sun.color, sun.intensity);
    l.position.set(...sun.position);
    l.castShadow = true;
    l.shadow = new FightSunShadow(mapSize);
    return l;
  }, [sun, mapSize]);
  useEffect(() => () => light.dispose(), [light]);
  return <primitive object={light} />;
}
