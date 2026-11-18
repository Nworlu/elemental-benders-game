// A message relay for online play, through this server. Some browsers (or
// their privacy extensions) block direct browser-to-browser connections; when
// both players load the game from this server (the same computer, the same
// Wi-Fi, or a tunnel), messages go through here instead.
//
//   GET  /api/relay/<code>?side=host|guest   a stream (server-sent events) of
//        the other side's messages. The host opens the room; a guest can only
//        join a room whose host is there.
//   POST /api/relay/<code>  { side, msgs: [...] }   messages for the other side.
//
// Rooms live in this server's memory and vanish when both sides leave. So the
// relay only works on one always-on server (the dev server, or a game server
// of our own): on Vercel each request can land on a different short-lived copy
// of the server that knows nothing of the room, so it says it is not there
// (503) and the players connect directly instead (net.ts).

type Side = "host" | "guest";
type Room = { streams: Partial<Record<Side, ReadableStreamDefaultController<Uint8Array>>> };

const g = globalThis as unknown as { __relayRooms?: Map<string, Room> };
const rooms: Map<string, Room> = (g.__relayRooms ??= new Map());
const encoder = new TextEncoder();

function push(c: ReadableStreamDefaultController<Uint8Array> | undefined, data: string): void {
  if (!c) return;
  try {
    c.enqueue(encoder.encode(`data: ${data}\n\n`));
  } catch {
    // that side has gone
  }
}

const other = (s: Side): Side => (s === "host" ? "guest" : "host");
const validCode = (code: string) => /^[A-Z2-9]{5}$/.test(code);

/** Whether this server can keep rooms: not on serverless hosting. */
const relayAvailable = () => !process.env.VERCEL && process.env.RELAY !== "off";
const unavailable = () => new Response("relay unavailable here", { status: 503 });

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!relayAvailable()) return unavailable();
  const { code } = await params;
  const side = new URL(request.url).searchParams.get("side") as Side | null;
  if (!validCode(code) || (side !== "host" && side !== "guest")) return new Response("bad request", { status: 400 });
  const existing = rooms.get(code);
  if (side === "host" && existing?.streams.host) return new Response("room taken", { status: 409 });
  if (side === "guest" && !existing?.streams.host) return new Response("no such room", { status: 404 });
  if (side === "guest" && existing?.streams.guest) return new Response("room full", { status: 409 });
  const room = existing ?? { streams: {} };
  rooms.set(code, room);

  let keepAlive: ReturnType<typeof setInterval> | null = null;
  const leave = () => {
    if (keepAlive) clearInterval(keepAlive);
    delete room.streams[side];
    push(room.streams[other(side)], JSON.stringify({ t: "__left" }));
    if (!room.streams.host && !room.streams.guest) rooms.delete(code);
  };
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      room.streams[side] = controller;
      controller.enqueue(encoder.encode(": open\n\n"));
      // Both here: tell both sides they are connected.
      if (room.streams.host && room.streams.guest) {
        push(room.streams.host, JSON.stringify({ t: "__peer" }));
        push(room.streams.guest, JSON.stringify({ t: "__peer" }));
      }
      keepAlive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          leave();
        }
      }, 15000);
      request.signal.addEventListener("abort", () => {
        leave();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      leave();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!relayAvailable()) return unavailable();
  const { code } = await params;
  const room = rooms.get(code);
  if (!room) return new Response("no such room", { status: 404 });
  const body = (await request.json()) as { side?: Side; msgs?: unknown[] };
  if ((body.side !== "host" && body.side !== "guest") || !Array.isArray(body.msgs)) return new Response("bad request", { status: 400 });
  const to = room.streams[other(body.side)];
  for (const m of body.msgs) push(to, JSON.stringify(m));
  return new Response(null, { status: 204 });
}
