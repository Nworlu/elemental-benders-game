import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Online play while developing: a friend loads the game from this computer,
  // on the same network (its local IP address) or through a tunnel. The dev
  // server blocks other origins unless they are listed here.
  // The git branch Vercel builds from, so production (main) can leave unfinished features out (src/game/features.ts).
  env: { BUILD_BRANCH: process.env.VERCEL_GIT_COMMIT_REF ?? "" },
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local", "*.trycloudflare.com", "*.ngrok-free.app", "*.loca.lt"],
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
