import type { components } from "./core-api";
import type { Login } from "./login";

export type Account = components["schemas"]["Account"];
export type Thread = components["schemas"]["ListedThread"];
export type Person = components["schemas"]["Person"];
export type ReadThread = components["schemas"]["ReadThread"];
export type Message = components["schemas"]["Message"];
export type Body = components["schemas"]["Body"];
export type ThreadPage = components["schemas"]["ThreadPage"];
export type ThreadChange = components["schemas"]["ThreadChange"];
export type ModifiedThread = components["schemas"]["ModifiedThread"];
/** A place that a thread can be in. */
export type Place = Pick<components["schemas"]["Place"], "id" | "canMoveTo">;

/** What the app opens with. */
export interface Startup {
  /** Each with its inbox. */
  accounts: Account[];
  places: Place[];
}

/** This login belongs to nobody who has a jmail account. */
export class NoAccount extends Error {}

/** Core has no such thing, or doesn't say so to this login. */
export class NotThere extends Error {}

/** Core gave no answer, or an error of its own. What it was asked for may have been done. */
export class Unsure extends Error {}

/** What the app asks core for. */
export interface Core {
  /** The accounts of whoever is logged in, each with its inbox, and the places that there are. */
  startup: () => Promise<Startup>;
  /** A page of a list: a place, `all` or `unread`. The newest threads, or with `before`, the `next` of a page, older ones. */
  list: (account: string, list: string, before?: string) => Promise<ThreadPage>;
  /** A thread, with what its newest messages say. With `before`, older ones in place of those. */
  thread: (account: string, thread: string, before?: string) => Promise<ReadThread>;
  /** What one message says. */
  body: (account: string, message: Message) => Promise<Body>;
  /** Links to files of a message, in the same order. There is none for a file that is gone. */
  links: (account: string, message: string, files: string[]) => Promise<(string | undefined)[]>;
  /** Changes a thread, and gives it as it is then. That may not be as asked, or have a `problem`. */
  modify: (account: string, change: ThreadChange) => Promise<ModifiedThread>;
}

const WAIT = 15_000;
/** How many files core gives links to in one call. */
const MOST_LINKS = 50;

export function openCore(api: string, token: Login["token"], get: typeof fetch): Core {
  /** Asks once more if core refuses the token, with a new one. With a `body` it is a POST. */
  async function ask(
    path: string,
    body?: unknown,
    more: Record<string, string> = {},
  ): Promise<unknown> {
    const post = body !== undefined;
    const send = (access: string) =>
      get(`${api}/v1/${path}`, {
        ...(post && { method: "POST", body: JSON.stringify(body) }),
        headers: {
          Authorization: `Bearer ${access}`,
          ...(post && { "Content-Type": "application/json" }),
          ...more,
        },
        signal: AbortSignal.timeout(WAIT),
      }).catch(unsure);
    const access = await token();
    let response = await send(access);
    if (response.status === 401) {
      response = await send(await token(access));
    }
    if (response.status === 403) {
      throw new NoAccount();
    }
    // An address that somebody typed can have an ID that core calls wrong, with a 400. For a POST, that is a
    // fault in what the app sent.
    if (response.status === 404 || (response.status === 400 && !post)) {
      throw new NotThere(`core gave a ${response.status}`);
    }
    if (response.status >= 500) {
      throw new Unsure(`core gave a ${response.status}`);
    }
    if (!response.ok) {
      throw new Error(`core gave a ${response.status}`);
    }
    return response.json().catch(unsure);
  }

  /** For a POST that changes something. The key lets it be sent twice, and done once. */
  async function askOnce(path: string, body: unknown): Promise<unknown> {
    const key = { "Idempotency-Key": crypto.randomUUID() };
    try {
      return await ask(path, body, key);
    } catch (error) {
      if (error instanceof Unsure) {
        return ask(path, body, key);
      }
      throw error;
    }
  }

  return {
    startup: async () => {
      const { accounts, places } = fields(await ask("startup"));
      if (!isListOf(accounts, isAccount) || !isListOf(places, isPlace)) {
        throw wrong();
      }
      if (accounts.length === 0) {
        throw new NoAccount();
      }
      return { accounts, places };
    },
    list: async (account, list, before) => {
      const page = await ask(`accounts/${account}/threads?list=${list}${from(before)}`);
      if (!isPage(page)) {
        throw wrong();
      }
      return page;
    },
    thread: async (account, thread, before) => {
      const read = await ask(`accounts/${account}/threads/${thread}?content=auto${from(before)}`);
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
    links: async (account, message, files) => {
      const calls: Promise<(string | undefined)[]>[] = [];
      for (let start = 0; start < files.length; start += MOST_LINKS) {
        calls.push(some(account, message, files.slice(start, start + MOST_LINKS)));
      }
      return (await Promise.all(calls)).flat();
    },
    modify: async (account, change) => {
      const { threads } = fields(
        await askOnce(`accounts/${account}/threads:modify`, { threads: [change] }),
      );
      const result: unknown = Array.isArray(threads) ? threads[0] : undefined;
      if (!isModifiedThread(result, change.id)) {
        throw wrong();
      }
      return result;
    },
  };

  async function some(account: string, message: string, wanted: string[]) {
    const { files } = fields(
      await ask(`accounts/${account}/files:link`, {
        files: wanted.map((file) => ({ message, file })),
      }),
    );
    if (!isListOf(files, isLink) || files.length !== wanted.length) {
      throw wrong();
    }
    if (files.some((one, place) => one.message !== message || one.file !== wanted[place])) {
      throw wrong();
    }
    return files.map(({ url }) => url);
  }
}

const from = (before: string | undefined) =>
  before === undefined ? "" : `&before=${encodeURIComponent(before)}`;

function unsure(cause: unknown): never {
  throw new Unsure("core gave no answer", { cause });
}

function wrong(): Error {
  return new Error("core's answer isn't as its document says");
}

// These look only at what the app shows, so that a wrong answer is an error here, and not a page
// that breaks.

function isAccount(value: unknown): value is Account {
  const { id, name, counts, inbox, liveChannel } = fields(value);
  return (
    typeof id === "string" &&
    typeof name === "string" &&
    typeof liveChannel === "string" &&
    liveChannel !== "" &&
    isListOf(counts, isCount) &&
    isPage(inbox)
  );
}

function isCount(value: unknown): value is Account["counts"][number] {
  const { list, total, unread } = fields(value);
  return isText(list) && typeof total === "number" && typeof unread === "number";
}

function isPlace(value: unknown): value is Place {
  const { id, canMoveTo } = fields(value);
  return isText(id) && typeof canMoveTo === "boolean";
}

function isPage(value: unknown): value is ThreadPage {
  const { threads, more, next } = fields(value);
  return isListOf(threads, isThread) && typeof more === "boolean" && isMaybeText(next);
}

function isThread(value: unknown): value is Thread {
  const { id, subject, people, preview, unread, lastAt, count, arrived, place } = fields(value);
  return (
    typeof id === "string" &&
    typeof subject === "string" &&
    typeof preview === "string" &&
    typeof unread === "boolean" &&
    isTime(lastAt) &&
    typeof count === "number" &&
    typeof arrived === "number" &&
    typeof place === "string" &&
    isListOf(people, isPerson)
  );
}

/** It has the thread, unless there is none. */
function isModifiedThread(value: unknown, asked: string): value is ModifiedThread {
  const { id, thread, problem } = fields(value);
  return (
    id === asked &&
    isMaybeText(problem) &&
    (thread === undefined ? problem !== undefined : isThread(thread) && thread.id === asked)
  );
}

function isPerson(value: unknown): value is Person {
  const { value: address, name } = fields(value);
  return typeof address === "string" && isMaybeText(name);
}

function isReadThread(value: unknown): value is ReadThread {
  const { thread, messages, more, next } = fields(value);
  return (
    isThread(thread) &&
    isListOf(messages, isMessage) &&
    typeof more === "boolean" &&
    isMaybeText(next)
  );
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
  const { id, role, mediaType, name, size } = fields(value);
  return (
    isText(id) &&
    isText(role) &&
    isText(mediaType) &&
    isMaybeText(name) &&
    typeof size === "number" &&
    size >= 0
  );
}

function isLink(value: unknown): value is components["schemas"]["FileLink"] {
  const { message, file, url, problem } = fields(value);
  return (
    isText(message) && isText(file) && (url === undefined ? isText(problem) : isSafeAddress(url))
  );
}

/** The host becomes part of a frame's limits, where a "*" or a ";" would say something else. */
function isSafeAddress(value: unknown): value is string {
  const url = isText(value) ? URL.parse(value) : null;
  return url?.protocol === "https:" && /^[a-z0-9.-]+$/.test(url.hostname);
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
