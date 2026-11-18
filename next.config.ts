import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Online play while developing: a friend loads the game from this computer,
  // on the same network (its local IP address) or through a tunnel. The dev
  // server blocks other origins unless they are listed here.
  // The git branch Vercel builds from, so production (main) can leave unfinished features out (src/game/features.ts).
  env: { BUILD_BRANCH: process.env.VERCEL_GIT_COMMIT_REF ?? "" },
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local", "*.trycloudflare.com", "*.ngrok-free.app", "*.loca.lt"],
  // The fighters' models and clips are the big downloads, and their names do not change when
  // they do. So a browser keeps them an hour without asking, and after that uses what it has
  // straight away while it checks for a newer copy in the background (a changed file shows on
  // the visit after). Without this every file is asked about again on every visit.
  async headers() {
    const cache = [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=604800" }];
    return [
      { source: "/models/:path*", headers: cache },
      { source: "/animations/:path*", headers: cache },
    ];
  },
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
