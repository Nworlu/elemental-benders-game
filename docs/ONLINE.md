# Online play

Two players, one hosting a room with a 5-letter code, the other joining with it.

## How the two connect

1. **Directly, browser to browser (WebRTC).** The fastest way: nothing sits between the
   two players, so the delay is only the distance between their homes (typically 20–80 ms
   in the same country). PeerJS's free public server only introduces the two browsers;
   STUN servers (Google's and Cloudflare's, see `src/app/api/ice/route.ts`) help them find
   a way through their home routers. This works for most home networks.
2. **Through a TURN server**, for networks that do not allow a direct connection (strict
   routers, some mobile and office networks). Optional: see below.
3. **Through this game's own server relay** (`/api/relay`), only where the game runs on one
   always-on server (`next dev` on your computer, for players on the same Wi-Fi). It keeps
   rooms in memory, so it cannot work on Vercel, where each request may reach a different
   short-lived copy of the server; there it answers 503 and is skipped.

The fight HUD shows which one is in use ("direct" or "relayed") and the round-trip time.

## Adding a TURN server (when some players cannot connect)

Any TURN provider works; two with free tiers:

- **Metered** (metered.ca → "Open Relay" / TURN server): gives fixed `turn:` URLs, a username
  and a credential.
- **Cloudflare Realtime TURN**: generates credentials from an API key.

Set these in Vercel → Project → Settings → Environment Variables (and in `.env.local` to try
them locally), then redeploy:

```
TURN_URLS=turn:global.relay.metered.ca:80,turn:global.relay.metered.ca:443,turns:global.relay.metered.ca:443?transport=tcp
TURN_USERNAME=...
TURN_CREDENTIAL=...
```

The browser needs these to use the TURN server, so players can see them; that is normal for
TURN. Keep them out of the repository all the same.

## How a match stays in step

- Each player's game runs both fighters: its own from the keyboard and mouse, the other from
  what they send (held keys, aim, and every press), 30 times a second on a direct link.
- The other fighter is drawn where it is *now*: where it was when sent, moved on by its speed
  for half the round trip plus the time since the message arrived.
- Each game decides the hits its own player takes (so its health is the true one); the host
  runs the rounds and the timer.
- The first round starts only when both players have loaded the arena and both fighters.
