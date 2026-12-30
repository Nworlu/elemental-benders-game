"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { RootState } from "@react-three/fiber";
import { clockHeld, gameNow } from "./clock";

/**
 * Something the fight does every frame. Use it in place of useFrame for
 * everything in the arena: it does nothing while the fight is paused, even when
 * a frame is drawn then (the window resized, a setting changed).
 *
 * `delta` is the time since the last frame and `time` the time since the first,
 * both in seconds and both without the time spent paused.
 */
export function useGameFrame(step: (state: RootState, delta: number, time: number) => void): void {
  const first = useRef<number | null>(null);
  const last = useRef(0);
  useFrame((state, frameDelta) => {
    if (clockHeld()) return;
    const now = gameNow();
    const delta = first.current === null ? frameDelta : (now - last.current) / 1000;
    first.current ??= now;
    last.current = now;
    step(state, delta, (now - first.current) / 1000);
  });
}
