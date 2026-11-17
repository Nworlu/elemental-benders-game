"use client";

import { useEffect, useState } from "react";

export function ClickToPlay() {
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const onChange = () => setLocked(document.pointerLockElement !== null);
    document.addEventListener("pointerlockchange", onChange);
    return () => document.removeEventListener("pointerlockchange", onChange);
  }, []);

  if (locked) return null;

  return (
    <button
      type="button"
      onClick={() => document.getElementById("game-canvas")?.requestPointerLock()}
      className="absolute inset-0 grid place-items-center bg-black/40 text-white"
    >
      <span className="rounded-lg bg-black/60 px-6 py-4 text-center">
        <span className="block text-xl font-semibold">Click to play</span>
        <span className="mt-1 block text-sm opacity-80">
          WASD move · Shift sprint · Space jump · Mouse look · Esc pause
        </span>
      </span>
    </button>
  );
}
