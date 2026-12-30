import type { components } from "./core-api";
import type { Login } from "./login";

export type Account = components["schemas"]["Account"];
export type Thread = components["schemas"]["ListedThread"];
export type Person = components["schemas"]["Person"];
export type ReadThread = components["schemas"]["ReadThread"];
export type Message = components["schemas"]["Message"];
export type Body = components["schemas"]["Body"];

/** This login belongs to nobody who has a jmail account. */
export class NoAccount extends Error {}

/** Core has no such thing, or doesn't say so to this login. */
export class NotThere extends Error {}

/** What the app asks core for. */
export interface Core {
  /** The accounts of whoever is logged in, each with its inbox. */
  startup: () => Promise<Account[]>;
  /** A thread, with what its newest messages say. */
  thread: (account: string, thread: string) => Promise<ReadThread>;
  /** What one message says. */
  body: (account: string, message: Message) => Promise<Body>;
}

const WAIT = 15_000;

export function openCore(api: string, token: Login["token"], get: typeof fetch): Core {
  /** Asks once more if core refuses the token, with a new one. */
  async function ask(path: string): Promise<unknown> {
    const send = (access: string) =>
      get(`${api}/v1/${path}`, {
        headers: { Authorization: `Bearer ${access}` },
        signal: AbortSignal.timeout(WAIT),
      });
    const access = await token();
    let response = await send(access);
    if (response.status === 401) {
      response = await send(await token(access));
    }
    if (response.status === 403) {
      throw new NoAccount();
    }
    // An address that somebody typed can have an ID that core calls wrong, with a 400.
    if (response.status === 404 || response.status === 400) {
      throw new NotThere(`core gave a ${response.status}`);
    }
    if (!response.ok) {
      throw new Error(`core gave a ${response.status}`);
    }
    return response.json();
  }

  return {
    startup: async () => {
      const { accounts } = fields(await ask("startup"));
      if (!isListOf(accounts, isAccount)) {
        throw wrong();
      }
      if (accounts.length === 0) {
        throw new NoAccount();
      }
      return accounts;
    },
    thread: async (account, thread) => {
      const read = await ask(`accounts/${account}/threads/${thread}?content=auto`);
      if (!isReadThread(read)) {
        throw wrong();
      }
      return read;
    },
    body: async (account, { id, content }) => {
      const body = await ask(`accounts/${account}/messages/${id}/content/${content.version}`);
      if (!isBody(body)) {
        throw wrong();
      }
      return body;
    },
  };
}

function wrong(): Error {
  return new Error("core's answer isn't as its document says");
}

// These look only at what the app shows, so that a wrong answer is an error here, and not a page
// that breaks.

function isAccount(value: unknown): value is Account {
  const { id, name, totals, inbox, liveChannel } = fields(value);
  const { threads, more } = fields(inbox);
  return (
    typeof id === "string" &&
    typeof name === "string" &&
    typeof liveChannel === "string" &&
    liveChannel !== "" &&
    typeof fields(fields(totals)["inbox"])["unread"] === "number" &&
    typeof more === "boolean" &&
    isListOf(threads, isThread)
  );
}

function isThread(value: unknown): value is Thread {
  const { id, subject, people, preview, unread, lastAt, count } = fields(value);
  return (
    typeof id === "string" &&
    typeof subject === "string" &&
    typeof preview === "string" &&
    typeof unread === "boolean" &&
    isTime(lastAt) &&
    typeof count === "number" &&
    isListOf(people, isPerson)
  );
}

function isPerson(value: unknown): value is Person {
  const { value: address, name } = fields(value);
  return typeof address === "string" && isMaybeText(name);
}

function isReadThread(value: unknown): value is ReadThread {
  const { thread, messages, more } = fields(value);
  return isThread(thread) && isListOf(messages, isMessage) && typeof more === "boolean";
}

function isMessage(value: unknown): value is Message {
  const message = fields(value);
  const { version, body } = fields(message["content"]);
  return (
    typeof message["id"] === "string" &&
    (message["direction"] === "in" || message["direction"] === "out") &&
    isTime(message["sortAt"]) &&
    isListOf(message["participants"], isParticipant) &&
    typeof message["participantCount"] === "number" &&
    isListOf(message["deliveredTo"], isText) &&
    typeof message["read"] === "boolean" &&
    isText(message["senderVerified"]) &&
    typeof message["suspect"] === "boolean" &&
    typeof message["truncated"] === "boolean" &&
    typeof message["lossy"] === "boolean" &&
    isListOf(message["files"], isFile) &&
    typeof message["fileCount"] === "number" &&
    typeof version === "string" &&
    (body === undefined || isBody(body))
  );
}

function isParticipant(value: unknown): value is Message["participants"][number] {
  return isText(fields(value)["role"]) && isPerson(value);
}

function isFile(value: unknown): value is Message["files"][number] {
  const { role, mediaType, name } = fields(value);
  return isText(role) && isText(mediaType) && isMaybeText(name);
}

function isBody(value: unknown): value is Body {
  const { text, html } = fields(value);
  return isText(text) && isMaybeText(html);
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function isMaybeText(value: unknown): value is string | undefined {
  return value === undefined || isText(value);
}

function isTime(value: unknown): value is string {
  return isText(value) && !Number.isNaN(Date.parse(value));
}

function isListOf<T>(value: unknown, isOne: (one: unknown) => one is T): value is T[] {
  return Array.isArray(value) && value.every(isOne);
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}
