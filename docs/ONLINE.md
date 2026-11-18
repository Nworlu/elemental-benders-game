# Online play

Two players, one hosting a room with a 5-letter code, the other joining with it. **Both must
be signed in** (the room lives in the game's database, and only signed-in players may use it).

## How the two connect

1. **The hand-off, through the game's own database.** The host makes `rooms/<code>` in
   Firestore; the guest claims it. Each writes only its half of the WebRTC hand-off (the
   host's offer, the guest's answer) and its connection candidates (`hostIce`, `guestIce`).
   `firestore.rules` lets only the host and the guest who claimed a room use it, and nobody
   can list rooms: only someone with the code finds one. The host deletes the room on leaving.
   (Rooms also carry `expiresAt`; with billing on, `firestore.indexes.json` makes Firestore
   delete stale ones by itself: `firebase deploy --only firestore:indexes`. Without it a room
   left behind by a crash just stays, unused; its code is never handed out again.)
2. **Then directly, browser to browser (WebRTC).** Nothing sits between the two players, so
   the delay is only the distance between their homes. STUN servers (Google's and
   Cloudflare's, see `src/app/api/ice/route.ts`) help them through their home routers.
3. **Through a TURN server**, for networks that block a direct connection (strict routers,
   some mobile and office networks). See below.

Two channels: one reliable and in order for the game's events (hello, start, presses, the
match), and one that never waits for a lost packet for the position updates (a late one is
dropped: a newer one is already on its way). That keeps a lost packet from holding up the
fight.

If the connection drops mid-match, the match pauses ("Reconnecting…"), the host restarts
the connection through the room (an ICE restart), and it gives up after 20 seconds.

The fight HUD shows which link is in use ("direct" or "relayed") and the round-trip time.

Nothing here runs on the game's own server (Vercel): the database and the two browsers do it
all, so more players means more rooms in Firestore, not more load on the server.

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
