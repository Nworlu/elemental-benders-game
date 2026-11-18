"use client";

import dynamic from "next/dynamic";

// WebGL never renders on the server, so the canvas is loaded client-only.
const GameCanvas = dynamic(() => import("./GameCanvas"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 grid place-items-center bg-slate-900 text-slate-200">
      Loading…
    </div>
  ),
});

export function GameLoader() {
  return <GameCanvas />;
}
