/**
 * Instant team chat (owner request 18 Dec 2026). A small WebSocket client for the Laravel Reverb server, which speaks the
 * Pusher protocol. It listens to one contract's chat channel and only learns "a message was posted" or "someone's typing
 * changed"; the page then fetches the chat through the normal, access-checked API. If the connection cannot be made, the
 * page keeps its regular checks, so the chat still works, only less instantly.
 */

export type TeamChatSocketConfig = { readonly key: string; readonly url: string | null };
export type TeamChatActivityKind = "message" | "typing";

type Options = {
  readonly config: TeamChatSocketConfig;
  readonly contractId: string;
  readonly csrfToken: () => string | null;
  readonly onActivity: (kind: TeamChatActivityKind) => void;
  /** true once the channel is listening; false when the connection drops (it then retries by itself). */
  readonly onLive: (live: boolean) => void;
  /** Another chat on the same connection (tender questions, 19 Dec 2026): its channel, sign-in address and extra body. */
  readonly channel?: string;
  readonly authUrl?: string;
  readonly authBody?: Readonly<Record<string, string>>;
};

const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
const PING_MS = 25_000;

function socketAddress(config: TeamChatSocketConfig): string {
  const base = config.url ?? `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;
  return `${base.replace(/\/$/, "")}/app/${encodeURIComponent(config.key)}?protocol=7&client=js&version=8.4.0&flash=false`;
}

function readJson(text: unknown): Record<string, unknown> | null {
  if (typeof text !== "string")
    return text !== null && typeof text === "object" ? (text as Record<string, unknown>) : null;
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Starts listening; returns a function that stops for good. */
export function listenToTeamChat({
  config,
  contractId,
  csrfToken,
  onActivity,
  onLive,
  channel: otherChannel,
  authUrl,
  authBody,
}: Options): () => void {
  const channel = otherChannel ?? `private-contract-team-chat.${contractId}`;
  let socket: WebSocket | null = null;
  let stopped = false;
  let attempt = 0;
  let retryTimer: number | undefined;
  let pingTimer: number | undefined;

  const send = (event: string, data: Record<string, unknown> = {}) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ event, data }));
  };

  async function subscribe(socketId: string) {
    const token = csrfToken();
    if (!token) return;
    try {
      const response = await fetch(
        authUrl ?? `/api/contracts/${encodeURIComponent(contractId)}/team-chat/socket-auth`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
          body: JSON.stringify({ ...authBody, socket_id: socketId }),
        },
      );
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        // Not allowed to listen (signed out or no longer on the contract): stop trying; the page's checks show why.
        stop();
        return;
      }
      const answer = (await response.json().catch(() => null)) as { auth?: unknown } | null;
      if (!response.ok || typeof answer?.auth !== "string") throw new Error("not signed");
      send("pusher:subscribe", { channel, auth: answer.auth });
    } catch {
      socket?.close();
    }
  }

  function connect() {
    if (stopped) return;
    try {
      socket = new WebSocket(socketAddress(config));
    } catch {
      retry();
      return;
    }
    socket.onmessage = (message) => {
      const frame = readJson(message.data);
      if (!frame || typeof frame.event !== "string") return;
      const data = readJson(frame.data);
      if (frame.event === "pusher:connection_established" && typeof data?.socket_id === "string") {
        void subscribe(data.socket_id);
      } else if (frame.event === "pusher:ping") {
        send("pusher:pong");
      } else if (frame.event === "pusher_internal:subscription_succeeded" && frame.channel === channel) {
        attempt = 0;
        onLive(true);
      } else if (frame.event === "activity" && frame.channel === channel) {
        if (data?.kind === "message" || data?.kind === "typing") onActivity(data.kind);
      }
    };
    socket.onclose = () => {
      socket = null;
      onLive(false);
      retry();
    };
    socket.onerror = () => socket?.close();
  }

  function retry() {
    if (stopped) return;
    window.clearTimeout(retryTimer);
    const delay = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)];
    attempt += 1;
    retryTimer = window.setTimeout(connect, delay);
  }

  function stop() {
    stopped = true;
    window.clearTimeout(retryTimer);
    window.clearInterval(pingTimer);
    if (socket) {
      socket.onclose = null;
      socket.close();
      socket = null;
    }
    onLive(false);
  }

  pingTimer = window.setInterval(() => send("pusher:ping"), PING_MS);
  connect();
  return stop;
}
