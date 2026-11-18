// How two players' browsers find a way to each other for a direct connection
// (WebRTC "ICE servers"). STUN lets most home networks connect straight to each
// other; a TURN server relays the connection for the networks that cannot
// (strict routers, some mobile networks, some firewalls). TURN is optional and
// set in the environment (Vercel → Settings → Environment Variables):
//
//   TURN_URLS        comma-separated, e.g. "turn:global.relay.metered.ca:80,turns:global.relay.metered.ca:443?transport=tcp"
//   TURN_USERNAME
//   TURN_CREDENTIAL
//
// The browser needs these to use the TURN server at all, so they are not
// secret from players; keep them out of the repository all the same.

import { connection } from "next/server";

type IceServer = { urls: string | string[]; username?: string; credential?: string };

const STUN: IceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  { urls: "stun:stun.cloudflare.com:3478" },
];

export async function GET() {
  await connection(); // read the environment on each request, not once at build time
  const urls = (process.env.TURN_URLS ?? "").split(",").map((u) => u.trim()).filter((u) => /^turns?:/.test(u));
  const turn: IceServer[] = urls.length && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL
    ? [{ urls, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL }]
    : [];
  return Response.json({ iceServers: [...STUN, ...turn], turn: turn.length > 0 }, { headers: { "Cache-Control": "no-store" } });
}
