import ReconnectingWebSocket from "partysocket/ws";
import { type Browser, type Login, LoginEnded } from "./login";

export interface LiveSettings {
  /** Where to connect, with wss. */
  url: string;
  /** The name of the same service for ordinary requests, which it wants to see beside a token. */
  host: string;
}

/** Hears from core at once when something changes, over AWS AppSync Events. */
export interface Live {
  /** Listens to these channels and no others. With none, the connection closes. */
  listen: (channels: string[]) => void;
  /** Somebody looks at the page: doesn't wait to connect again, if the connection has gone. */
  hurry: () => void;
  /** Connects again now, whatever there is. */
  restart: () => void;
}

/** What it tells. None of it comes after `listen([])`. */
export interface Hears {
  /**
   * Something changed in these threads. There are none if it can't say which, such as when it begins to listen
   * again, as it missed whatever came before.
   */
  changed: (threads: string[]) => void;
  /** Whether it now listens to every channel. */
  listening: (all: boolean) => void;
  /** The login is over. */
  ended: (error: LoginEnded) => void;
}

/** For the connection, and then for the first answer on it. */
const WAIT = 15_000;
/** How long the service may be silent, if it doesn't say. */
const SILENCE = 300_000;
/** A channel that is refused, or that nothing is heard of, is asked for again after this. */
const ASK_AGAIN = 60_000;
/** The least time between two renewals of a token that may have been refused. */
const RENEW_AGAIN = 300_000;

/**
 * The protocol is AppSync's:
 * https://docs.aws.amazon.com/appsync/latest/eventapi/event-api-websocket-protocol.html
 * partysocket only connects again, with longer and longer waits. Tokens go into what is sent, and nowhere else.
 */
export function openLive(
  settings: LiveSettings,
  token: Login["token"],
  Socket: Browser["WebSocket"],
  hears: Hears,
): Live {
  let wanted: string[] = [];
  let socket: ReconnectingWebSocket | undefined;
  /** Whether it waits before the next try. */
  let waiting = false;
  /** The service has taken this connection. */
  let taken = false;
  /** What was asked for on this connection, by an ID that no other connection had. */
  const asked = new Map<string, { channel: string; heard: boolean }>();
  let count = 0;
  /** A channel began since the last time that everything asked for had an answer. */
  let began = false;
  let told: boolean | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let again: ReturnType<typeof setInterval> | undefined;
  let quietFor = WAIT;
  let deadline = 0;
  /** The token of this try, and one that a try failed with before the service took it. */
  let used: string | undefined;
  let suspect: string | undefined;
  let renewed = -RENEW_AGAIN;

  /** What proves who this is. It isn't with the token `not`. */
  async function proof(not?: string): Promise<{ host: string; Authorization: string }> {
    try {
      return { host: settings.host, Authorization: await token(not) };
    } catch (error) {
      if (error instanceof LoginEnded && wanted.length > 0) {
        hears.ended(error);
      }
      throw error;
    }
  }

  /**
   * The token that a try mustn't use again. The browser doesn't say whether the service refused it or the network
   * failed, so this is only now and then. Otherwise each failure of the network would renew the login.
   */
  function refused(): string | undefined {
    if (suspect === undefined || performance.now() - renewed < RENEW_AGAIN) {
      return undefined;
    }
    renewed = performance.now();
    return suspect;
  }

  function start(): void {
    const mine = new ReconnectingWebSocket(
      settings.url,
      // For each try, as a token lasts minutes and this may go on for days.
      async () => {
        if (mine !== socket) {
          throw new Error("this connection isn't wanted any more");
        }
        waiting = false;
        used = undefined;
        const own = await proof(refused());
        used = own.Authorization;
        return ["aws-appsync-event-ws", `header-${base64url(own)}`];
      },
      {
        WebSocket: Socket,
        connectionTimeout: WAIT,
        // Not the same for everybody, as all lose their connection at the same moment if the service does.
        minReconnectionDelay: 1_000 + Math.random() * 2_000,
        maxReconnectionDelay: 50_000 + Math.random() * 10_000,
        reconnectionDelayGrowFactor: 2,
        // Otherwise what couldn't be sent would go out first on the next connection, with an old token.
        maxEnqueuedMessages: 0,
      },
    );
    socket = mine;
    waiting = false;
    const ifMine =
      <T>(work: (event: T) => void) =>
      (event: T) => {
        if (mine === socket) {
          work(event);
        }
      };
    mine.addEventListener("open", ifMine(opened));
    mine.addEventListener("message", ifMine(received));
    mine.addEventListener("close", ifMine(lost));
    // A token that didn't come is an error with no close.
    mine.addEventListener("error", ifMine(lost));
  }

  /** Forgets the connection that there was. */
  function clear(): void {
    clearTimeout(silence);
    clearInterval(again);
    taken = false;
    began = false;
    asked.clear();
  }

  function stop(): void {
    const old = socket;
    socket = undefined;
    clear();
    old?.close();
  }

  function restart(): void {
    if (wanted.length > 0) {
      stop();
      start();
      tell();
    }
  }

  function opened(): void {
    quietFor = WAIT;
    stillThere();
    send({ type: "connection_init" });
  }

  function lost(): void {
    if (!taken) {
      suspect = used ?? suspect;
    }
    clear();
    waiting = true;
    tell();
  }

  function stillThere(): void {
    clearTimeout(silence);
    deadline = Date.now() + quietFor;
    silence = setTimeout(restart, quietFor);
  }

  function received({ data }: MessageEvent): void {
    const { type, id, event, connectionTimeoutMs } = fields(parsed(data));
    if (type === "connection_ack") {
      quietFor = isWait(connectionTimeoutMs) ? connectionTimeoutMs : SILENCE;
      taken = true;
      suspect = undefined;
      askAll();
      clearInterval(again);
      again = setInterval(askAgain, ASK_AGAIN);
    }
    stillThere();
    const one = typeof id === "string" ? asked.get(id) : undefined;
    if (typeof id !== "string" || !one) {
      return;
    }
    if (type === "subscribe_success") {
      one.heard = true;
      began = true;
      settle();
    } else if (type === "subscribe_error") {
      asked.delete(id);
      settle();
    } else if (type === "data" || type === "broadcast_error") {
      hears.changed(threadsIn(event));
    }
  }

  function send(message: object): void {
    if (socket?.readyState === ReconnectingWebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  async function ask(channel: string): Promise<void> {
    count += 1;
    const id = String(count);
    asked.set(id, { channel, heard: false });
    try {
      const authorization = await proof();
      // The connection may have gone by now, and another have come.
      if (asked.has(id)) {
        send({ type: "subscribe", id, channel, authorization });
      }
    } catch {
      asked.delete(id);
      settle();
    }
  }

  /** Asks for each channel that wasn't asked for yet, and leaves those that aren't wanted. */
  function askAll(): void {
    for (const [id, { channel }] of asked) {
      if (!wanted.includes(channel)) {
        leave(id);
      }
    }
    const has = new Set([...asked.values()].map(({ channel }) => channel));
    for (const channel of wanted.filter((one) => !has.has(one))) {
      void ask(channel);
    }
  }

  function leave(id: string): void {
    asked.delete(id);
    send({ type: "unsubscribe", id });
  }

  function askAgain(): void {
    for (const [id, { heard }] of asked) {
      if (!heard) {
        leave(id);
      }
    }
    settle();
    askAll();
  }

  /** Once everything asked for has an answer, what was missed before that can be fetched. */
  function settle(): void {
    if (began && [...asked.values()].every(({ heard }) => heard)) {
      began = false;
      hears.changed([]);
    }
    tell();
  }

  function tell(): void {
    if (wanted.length === 0) {
      return;
    }
    const heard = new Set([...asked.values()].flatMap((one) => (one.heard ? [one.channel] : [])));
    const all = taken && wanted.every((channel) => heard.has(channel));
    if (all !== told) {
      told = all;
      hears.listening(all);
    }
  }

  return {
    listen: (channels) => {
      const next = [...new Set(channels)];
      if (next.length === wanted.length && next.every((channel) => wanted.includes(channel))) {
        return;
      }
      wanted = next;
      if (next.length === 0) {
        told = undefined;
        stop();
        return;
      }
      if (!socket) {
        start();
      } else if (taken) {
        askAll();
      }
      settle();
    },
    hurry: () => {
      // After a sleep, the computer's clock is ahead of what the timers have counted.
      if (waiting || (taken && Date.now() > deadline)) {
        restart();
      }
    },
    restart,
  };
}

/** The threads that a message names. It comes as text, and AppSync's document says as a list of texts. */
function threadsIn(event: unknown): string[] {
  const events: unknown[] = Array.isArray(event) ? event : [event];
  return events.flatMap((one) => {
    const { threads } = fields(parsed(one));
    return Array.isArray(threads) ? threads.filter((id) => typeof id === "string") : [];
  });
}

function parsed(text: unknown): unknown {
  try {
    return typeof text === "string" ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}

/** A timer takes no more than about 24 days, and one that got more would end at once. */
function isWait(value: unknown): value is number {
  return typeof value === "number" && value > 0 && value < 2 ** 31;
}

function base64url(value: object): string {
  return btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
