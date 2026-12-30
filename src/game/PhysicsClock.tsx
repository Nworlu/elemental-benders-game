"use client";

import { useEffect } from "react";
import { useRapier } from "@react-three/rapier";
import { clockRate } from "./clock";

type World = ReturnType<typeof useRapier>["world"];

/**
 * Make the physics keep the fight's time: in slow motion each of its steps moves
 * the world on by less. (It takes as many steps as ever, so slow motion is
 * smooth. The library sets the length of a step just before taking it and has no
 * setting for this, so the step itself is where it can be shortened.)
 */
function keepFightTime(world: World): () => void {
  const step = world.step;
  world.step = (...args) => {
    world.timestep *= clockRate();
    step.apply(world, args);
  };
  return () => {
    world.step = step;
  };
}

export function PhysicsClock() {
  const { world } = useRapier();
  useEffect(() => keepFightTime(world), [world]);
  return null;
}
