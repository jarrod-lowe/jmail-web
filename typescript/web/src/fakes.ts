import type {
  Account,
  AccountRules,
  Contact,
  DefaultRule,
  Body,
  LabelName,
  Message,
  MessagesChange,
  Place,
  ReadThread,
  Rule,
  RuleParts,
  SearchResults,
  Thread,
  ThreadChange,
} from "./core";
import { belongs, type Count, isOwnLabel } from "./lists";
import type { LiveSettings } from "./live";
import type { Browser, LoginSettings } from "./login";
import sample from "./rule-parts.sample.json";

/** Stand-ins for the browser, Cognito and core, for tests. All values are invented. */

export const ORIGIN = "https://app.example.com";
export const API = "https://api.example.com";
export const PAGES = "https://login.example.com";
export const LOGIN: LoginSettings = {
  issuer: "https://issuer.example.com/pool",
  pages: PAGES,
  clientId: "madeup",
  scopes: ["openid", "jmail-core/api"],
};
export const LIVE: LiveSettings = {
  url: "wss://live.example.com/event/realtime",
  host: "events.example.com",
};
export const SAVED = "jmail.login";

let threads = 0;

/** An invented thread, read, unless the test says otherwise. */
export function thread(changes: Partial<Thread> = {}): Thread {
  threads += 1;
  return {
    id: `madeup${threads}`,
    rev: "MADEUP",
    subject: `Made up ${threads}`,
    people: [{ kind: "email", value: "someone@example.com", name: "Someone" }],
    preview: "This is made up.",
    unread: false,
    lastAt: "2026-12-30T00:15:00.123Z",
    count: 1,
    arrived: 1,
    types: [{ type: "email", count: 1 }],
    place: "inbox",
    senderKind: "person",
    labels: [],
    ...changes,
  };
}

/** An invented rule that is on, unless the test says otherwise. Its ID makes its name. */
export const rule = (id: string, changes: Partial<Rule> = {}): Rule => ({
  id,
  when: "message.arrives",
  name: id.replace(/^./, (first) => first.toUpperCase()),
  enabled: true,
  steps: [{ run: "message", args: { message: { ref: "trigger.message" } } }],
  ...changes,
});

/** An invented contact, without a label unless the test says otherwise. */
export const contact = (
  name: string | undefined,
  addresses: string[],
  changes: Partial<Contact> = {},
): Contact => ({
  id: `ct_${(name ?? addresses[0] ?? "").toLowerCase().replace(/[^a-z]/g, "")}`,
  ...(name !== undefined && { name }),
  addresses: addresses.map((value) => ({ kind: "email", value })),
  labels: [],
  ...changes,
});

/** What a rule can be made of, as core gave it on 2027-01-01. */
export const ruleParts = (changes: Partial<RuleParts> = {}): RuleParts => ({
  ...sample,
  ...changes,
});

/** An invented starting rule, in its first version unless the test says otherwise. */
export const startingRule = (
  id: string,
  { enabled: _enabled, from: _from, problem: _problem, ...changes }: Partial<Rule> = {},
  rev = 1,
): DefaultRule => {
  const { enabled: _on, ...all } = rule(id, changes);
  return { ...all, rev };
};

/** An account's copy of a starting rule, as it is in that version. */
export const copyOf = ({ rev, ...starting }: DefaultRule, changes: Partial<Rule> = {}): Rule => ({
  ...starting,
  enabled: true,
  from: { id: starting.id, rev, edited: false },
  ...changes,
});

/** The labels that are on an invented thread, by their IDs. */
export const on = (...ids: string[]): Pick<Thread, "labels"> => ({
  labels: ids.map((id) => ({ id, by: "you", at: "2026-12-30T00:15:00.123Z" })),
});

/** Where a page starts that comes after a thread or a message, as core writes it. */
function cursorOf(last: { id: string; lastAt?: string; sortAt?: string } | undefined): string {
  const at = Date.parse(last?.lastAt ?? last?.sortAt ?? "1970-01-01T00:00:00Z");
  return `${String(at).padStart(15, "0")}-${last?.id ?? ""}`;
}

/** The first of these that come after a cursor, and where the ones after them start. */
function pageOf<T extends { id: string }>(all: T[], before: string | null, most: number) {
  const rest = all.filter((one) => before === null || cursorOf(one) < before);
  const found = rest.slice(0, most);
  const more = rest.length > most;
  return { found, more, ...(more && { next: cursorOf(found.at(-1)) }) };
}

/** An invented account, with an empty inbox unless the test gives threads. */
export function account({
  id = "madeup1",
  name = "Made up",
  unread = 0,
  threads: list = [] as Thread[],
  more = false,
  total = Math.max(list.length, unread),
} = {}): Account {
  return {
    id,
    name,
    language: "en",
    timeZone: "Pacific/Auckland",
    dayStartsAt: 7,
    counts: [{ list: "inbox", total, unread }],
    totals: { inbox: { total, unread } },
    inbox: { threads: list, more, ...(more && { next: cursorOf(list.at(-1)) }) },
    labels: [],
    liveChannel: `/madeup-live/changes/${id}`,
  };
}

/** The places as core gives them. */
export const places: Place[] = [
  "inbox",
  "now",
  "listen",
  "desk",
  "think",
  "day",
  "archive",
  "trash",
  "spam",
].map((id) => ({ id, canMoveTo: true }));

let messages = 0;

/** An invented email that came in, read, with a body, unless the test says otherwise. */
export function message(changes: Partial<Message> = {}): Message {
  messages += 1;
  return {
    id: `madeupmessage${messages}`,
    type: "email",
    direction: "in",
    sortAt: "2026-12-30T00:15:00.123Z",
    title: "Made up",
    participants: [
      { role: "from", kind: "email", value: "someone@example.com", name: "Someone" },
      { role: "to", kind: "email", value: "sam@example.com" },
    ],
    participantCount: 2,
    deliveredTo: ["sam@example.com"],
    read: true,
    senderVerified: "yes",
    senderKind: "person",
    suspect: false,
    truncated: false,
    lossy: false,
    files: [],
    fileCount: 0,
    content: { version: "0".repeat(64), body: { text: "This is made up." } },
    ...changes,
  };
}

function changesIn(body: unknown): ThreadChange[] {
  const sent: unknown = typeof body === "string" ? JSON.parse(body) : undefined;
  return isChanges(sent) ? sent.threads : [];
}

function isChanges(value: unknown): value is { threads: ThreadChange[] } {
  return typeof value === "object" && value !== null && "threads" in value;
}

function isMarks(value: unknown): value is MessagesChange {
  return typeof value === "object" && value !== null && "messages" in value;
}

function isContact(value: unknown): value is Partial<Contact> {
  return (
    typeof value === "object" &&
    value !== null &&
    ("addresses" in value || "labels" in value || "name" in value)
  );
}

const orderOf = ({ name, addresses }: Contact) => (name ?? addresses[0]?.value ?? "").toLowerCase();

type Keep = Pick<Storage, "getItem" | "setItem" | "removeItem"> & { all: () => string };

function storage(
  changed: (key: string, before: string | null, after: string | null) => void,
): Keep {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      const before = values.get(key) ?? null;
      values.set(key, value);
      changed(key, before, value);
    },
    removeItem: (key) => {
      const before = values.get(key) ?? null;
      if (values.delete(key)) {
        changed(key, before, null);
      }
    },
    all: () => JSON.stringify([...values]),
  };
}

/** Tells the other tabs of a change, as a browser does. */
class StorageChange extends Event {
  readonly key: string | null;
  readonly oldValue: string | null;
  readonly newValue: string | null;
  constructor(key: string | null, oldValue: string | null, newValue: string | null) {
    super("storage");
    this.key = key;
    this.oldValue = oldValue;
    this.newValue = newValue;
  }
}

export interface Tab extends Browser {
  sessionStorage: Keep;
  /** Where the browser was sent, in order. */
  went: string[];
  /** Puts the browser at this address, as a page that opens there. */
  goTo: (address: string) => void;
  /** The user comes back to this tab. */
  comeBack: () => void;
  /** Its window gets the focus, after another that was beside it. */
  focus: () => void;
  /** The back button brings this page back from sleep. */
  wake: () => void;
  /** The network is there again. */
  online: () => void;
}

/** A device: its tabs share the saved login, the locks and the network. */
export function device(network: typeof fetch, Socket: Browser["WebSocket"]) {
  const tabs: { tab: Tab; events: EventTarget }[] = [];
  let writer: EventTarget | undefined;
  const shared = storage((key, before, after) => {
    if (before === after) {
      return;
    }
    for (const { events } of tabs) {
      if (events !== writer) {
        events.dispatchEvent(new StorageChange(key, before, after));
      }
    }
  });
  let last: Promise<unknown> = Promise.resolve();
  const lockNames = new Set<string>();

  function request<T>(name: string, work: () => Promise<T>): Promise<T> {
    lockNames.add(name);
    const mine = last.then(work);
    last = mine.catch(() => undefined);
    return mine;
  }

  function openTab(address = `${ORIGIN}/`): Tab {
    const events = new EventTarget();
    // What the back button goes through.
    let entries = [{ at: new URL(address), state: null as unknown }];
    let place = 0;
    const here = () => entries[place] ?? { at: new URL(ORIGIN), state: null };
    const went: string[] = [];
    const go = (to: string | URL) => void went.push(String(to));
    const asWriter = <T>(change: () => T): T => {
      writer = events;
      try {
        return change();
      } finally {
        writer = undefined;
      }
    };
    const tab: Tab = {
      fetch: network,
      WebSocket: Socket,
      localStorage: {
        getItem: shared.getItem,
        setItem: (key, value) => asWriter(() => shared.setItem(key, value)),
        removeItem: (key) => asWriter(() => shared.removeItem(key)),
      },
      sessionStorage: storage(() => undefined),
      locks: { request },
      location: {
        get href() {
          return here().at.href;
        },
        get origin() {
          return here().at.origin;
        },
        get pathname() {
          return here().at.pathname;
        },
        assign: go,
        replace: go,
      },
      history: {
        get state() {
          return here().state;
        },
        replaceState: (state, _unused, to) => {
          entries[place] = { at: new URL(to ?? "", here().at), state };
        },
        pushState: (state, _unused, to) => {
          entries = [...entries.slice(0, place + 1), { at: new URL(to ?? "", here().at), state }];
          place += 1;
        },
        back: () => {
          place = Math.max(0, place - 1);
          events.dispatchEvent(new Event("popstate"));
        },
      },
      events: {
        addEventListener: events.addEventListener.bind(events) as Window["addEventListener"],
      },
      went,
      goTo: (to) => {
        entries = [{ at: new URL(to), state: null }];
        place = 0;
      },
      comeBack: () => {
        events.dispatchEvent(new Event("visibilitychange"));
      },
      focus: () => {
        events.dispatchEvent(new Event("focus"));
      },
      online: () => {
        events.dispatchEvent(new Event("online"));
      },
      wake: () => {
        events.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
      },
    };
    tabs.push({ tab, events });
    return tab;
  }

  return { openTab, saved: () => shared.getItem(SAVED), all: shared.all, lockNames };
}

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}

/** The browser's end of a connection, and what a test can do at the other. */
export class FakeSocket extends EventTarget {
  readyState: number = WebSocket.CONNECTING;
  binaryType = "blob";
  readonly sent: Record<string, unknown>[] = [];
  readonly url: string;
  readonly protocols: string[];
  /** Answers what the page sends. */
  answer: (what: Record<string, unknown>) => void = () => undefined;
  constructor(url: string, protocols: string[]) {
    super();
    this.url = url;
    this.protocols = protocols;
  }
  /** The access token that it was opened with. */
  get token(): unknown {
    const [, header = ""] = this.protocols;
    const text = atob(header.replace("header-", "").replaceAll("-", "+").replaceAll("_", "/"));
    return record(JSON.parse(text))["Authorization"];
  }
  send(text: string): void {
    const given = record(JSON.parse(text));
    this.sent.push(given);
    this.answer(given);
  }
  close(): void {
    this.readyState = WebSocket.CLOSED;
  }
  open(): void {
    this.readyState = WebSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }
  say(what: unknown): void {
    const data = typeof what === "string" ? what : JSON.stringify(what);
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
  /** The connection breaks. */
  drop(): void {
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(new CloseEvent("close", { code: 1006 }));
  }
}

/** AppSync Events. Until a test sets `works`, it leaves every connection without an answer. */
function liveUpdates(good: (token: unknown) => boolean) {
  const sockets: FakeSocket[] = [];
  const world = {
    sockets,
    works: false,
    /** Channels that nobody may listen to. */
    refused: new Set<string>(),
    open: () => sockets.filter(({ readyState }) => readyState === WebSocket.OPEN),
    /** What the newest connection listens to, by the ID that the page gave. */
    channels: () => {
      const has = new Map<unknown, unknown>();
      for (const { type, id, channel } of world.open().at(-1)?.sent ?? []) {
        if (type === "subscribe") {
          has.set(id, channel);
        } else if (type === "unsubscribe") {
          has.delete(id);
        }
      }
      return has;
    },
    /** Core says something on a channel. */
    publish: (channel: string, event: unknown) => {
      for (const [id, one] of world.channels()) {
        if (one === channel) {
          world.open().at(-1)?.say({ type: "data", id, event });
        }
      }
    },
    /** The class that the page makes its connections with. */
    Socket: class extends FakeSocket {
      constructor(url: string, protocols: string[]) {
        super(url, protocols);
        sockets.push(this);
        this.answer = ({ type, id, channel, authorization }) => {
          if (type === "connection_init") {
            this.say({ type: "connection_ack", connectionTimeoutMs: 300_000 });
          } else if (type === "subscribe") {
            const may =
              good(record(authorization)["Authorization"]) && !world.refused.has(String(channel));
            this.say({ type: may ? "subscribe_success" : "subscribe_error", id });
          }
        };
        queueMicrotask(() => {
          if (world.works && this.readyState === WebSocket.CONNECTING) {
            if (good(this.token)) {
              this.open();
            } else {
              this.drop();
            }
          }
        });
      }
    },
  };
  return world;
}

const isUnread = ({ direction, read }: Message) => direction === "in" && !read;

/** The messages of a thread once it is marked. Marking it read leaves alone the newest ones, which the client doesn't know. */
function marking(all: Message[], read: boolean, unknown: number): Message[] {
  const came = all.filter(({ direction }) => direction === "in");
  const those = read ? came.slice(Math.max(0, unknown)) : came.slice(0, 1);
  return all.map((one) => (those.includes(one) ? { ...one, read } : one));
}

/** A label as core keeps it. */
interface KeptLabel extends LabelName {
  isDeleted?: boolean;
}

/** What core answers to a search, if the test doesn't say. */
export const results = (...those: Thread[]): SearchResults => ({
  results: those.map((one) => result(one)),
  searchedByMeaning: true,
});

/** A thread that was found by its words, unless the test says otherwise. */
export const result = (
  one: Thread,
  changes: Partial<SearchResults["results"][number]> = {},
): SearchResults["results"][number] => ({
  thread: one,
  messages: [`of${one.id}`],
  foundBy: ["words", "meaning"],
  ...changes,
});

interface Call {
  address: string;
  method: string;
  form: URLSearchParams;
  authorization: string | null;
}

/**
 * Cognito and core. Each refresh token works once. `tokens` has every access and ID token that was
 * given out. A test can put an answer of its own in `next`, for the next call to that path.
 */
export function services() {
  const calls: Call[] = [];
  const tokens: string[] = [];
  const next = new Map<string, () => Response | Promise<Response>>();
  let count = 0;
  let good: string | undefined;
  const live = liveUpdates((token) => token === tokens.at(-2));
  const world = {
    live,
    calls,
    tokens,
    next,
    nonce: "",
    lifetime: 900,
    /** How many threads or messages core gives at once. */
    most: 50,
    accounts: [account({ threads: [thread({ id: "kiaora", subject: "Kia ora" })] })],
    /** What there is to read, by the IDs. */
    reads: new Map<string, ReadThread>(),
    bodies: new Map<string, Body>(),
    /** The threads that aren't in Sweep, by the account. */
    elsewhere: new Map<string, Thread[]>(),
    /** Whether a rule of the accounts marks a thread read when it is moved to Archive. */
    archivedIsRead: false,
    /** The labels that people made, by the account. */
    labels: new Map<string, KeptLabel[]>(),
    /** Each change that core was asked for, as it came. */
    changes: [] as ThreadChange[],
    /** What was searched for, in which account. */
    searched: [] as [string, unknown][],
    /** With what filters, one after the other. */
    filtered: [] as unknown[],
    /** What a search finds, by the account. */
    finds: new Map<string, SearchResults>(),
    /** The same of single messages. */
    marks: [] as MessagesChange[],
    /** The same of what was asked of the labels: how, of which one, and with what name. */
    labelChanges: [] as unknown[][],
    /** The rules, by the account. */
    rules: new Map<string, AccountRules>(),
    /** The starting rules as they are now, in their order, and what core calls that version. */
    starting: [] as DefaultRule[],
    startingVersion: "a1",
    /** What core was asked of the rules, but for getting them: how, of which one, and with what. */
    ruleChanges: [] as [string, unknown, Record<string, unknown>][],
    /** The contacts, by the account. */
    contacts: new Map<string, Contact[]>(),
    /** What core was asked of them, but for getting them: how, of which one, and with what. */
    contactChanges: [] as [string, string | undefined, Record<string, unknown>][],
    /** The contact that each key made. */
    contactKeys: new Map<string, string>(),
    /** How core was asked for the names of what a rule is made of. */
    partsAsked: [] as [string, RequestInit | undefined][],
    /** Changes what the ID token says. */
    claims: {} as Record<string, unknown>,
    paths: () => calls.map((call) => new URL(call.address, ORIGIN).pathname),
    /** The refresh token that works now. */
    good: () => good,
    give: () => {
      const { refresh_token } = grant();
      return refresh_token;
    },
    fetch: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const address = input instanceof Request ? input.url : String(input);
      const path = new URL(address, ORIGIN).pathname;
      const form = new URLSearchParams(
        init?.body instanceof URLSearchParams ? init.body : undefined,
      );
      const authorization = new Headers(init?.headers).get("authorization");
      const method = init?.method ?? "GET";
      calls.push({ address, method, form, authorization });
      const [, changed] = /^\/v1\/accounts\/(\w+)\/threads:modify$/.exec(path) ?? [];
      const asked = changed === undefined ? [] : changesIn(init?.body);
      world.changes.push(...asked);
      const [, labeller, which] =
        /^\/v1\/accounts\/(\w+)\/labels(:restore|\/\w+)?$/.exec(path) ?? [];
      const wantedOf = typeof init?.body === "string" ? record(JSON.parse(init.body)) : {};
      if (labeller !== undefined && method !== "GET") {
        const id = wantedOf["id"] ?? which?.slice(1);
        world.labelChanges.push([which === ":restore" ? "RESTORE" : method, id, wantedOf["name"]]);
      }
      const [, marked] = /^\/v1\/accounts\/(\w+)\/messages:modify$/.exec(path) ?? [];
      const marks = marked !== undefined && isMarks(wantedOf) ? wantedOf : undefined;
      if (marks) {
        world.marks.push(marks);
      }
      const [, searcher] = /^\/v1\/accounts\/(\w+)\/search$/.exec(path) ?? [];
      if (searcher !== undefined) {
        world.searched.push([searcher, wantedOf["text"]]);
        world.filtered.push(wantedOf["filters"]);
      }
      if (path === "/v1/rule-parts") {
        world.partsAsked.push([new URL(address, ORIGIN).search, init]);
      }
      const [, ruler, ruleId] = /^\/v1\/accounts\/(\w+)\/rules(?:\/([\w-]+))?$/.exec(path) ?? [];
      if (ruler !== undefined && method !== "GET") {
        world.ruleChanges.push([method, ruleId ?? wantedOf["id"], wantedOf]);
      }
      const [, keeper, contactId] =
        /^\/v1\/accounts\/(\w+)\/contacts(?:\/(\w+))?$/.exec(path) ?? [];
      if (keeper !== undefined && method !== "GET") {
        world.contactChanges.push([method, contactId, wantedOf]);
      }
      const own = next.get(path);
      if (own) {
        next.delete(path);
        return own();
      }
      const signedIn = authorization === `Bearer ${tokens.at(-2)}`;
      if (changed !== undefined) {
        if (asked.some(({ place, timer }) => place === "day" && !timer)) {
          return json({ error: { kind: "invalid" } }, 400);
        }
        return signedIn
          ? json({ threads: asked.map((change) => modify(changed, change)) })
          : json({}, 401);
      }
      if (searcher !== undefined) {
        return signedIn ? json(world.finds.get(searcher) ?? results()) : json({}, 401);
      }
      if (marked !== undefined && marks) {
        return signedIn ? mark(marked, marks) : json({}, 401);
      }
      if (labeller !== undefined) {
        return signedIn ? labelling(labeller, method, which, wantedOf) : json({}, 401);
      }
      if (path === "/v1/rule-parts") {
        return signedIn ? json(ruleParts()) : json({}, 401);
      }
      if (path === "/v1/default-rules") {
        return signedIn ? json(startingLists()) : json({}, 401);
      }
      if (ruler !== undefined) {
        return signedIn ? ruling(ruler, method, ruleId, wantedOf) : json({}, 401);
      }
      if (keeper !== undefined) {
        const key = new Headers(init?.headers).get("idempotency-key") ?? "";
        return signedIn ? keeping(keeper, method, contactId, wantedOf, key) : json({}, 401);
      }
      const [, lister] = /^\/v1\/accounts\/(\w+)\/threads$/.exec(path) ?? [];
      if (lister !== undefined) {
        const wanted = new URL(address).searchParams;
        const list = wanted.get("list") ?? "";
        if (isOwnLabel(list) && !labelsOf(lister).some(({ id }) => id === list)) {
          return json({}, 404);
        }
        const all = listOf(lister, list);
        const { found, ...rest } = pageOf(all, wanted.get("before"), world.most);
        return signedIn ? json({ threads: found, ...rest }) : json({}, 401);
      }
      const [, what, id] = /^\/v1\/accounts\/\w+\/(threads|messages)\/(\w+)/.exec(path) ?? [];
      if (what !== undefined && id !== undefined) {
        const found = what === "threads" ? world.reads.get(id) : world.bodies.get(id);
        const missing = found ? 200 : 404;
        if (found && "messages" in found && signedIn && !found.more) {
          const before = new URL(address).searchParams.get("before");
          const page = pageOf(found.messages, before, world.most);
          const { found: some, ...rest } = page;
          return json({ ...found, messages: some, ...rest });
        }
        return json(signedIn ? (found ?? {}) : {}, signedIn ? missing : 401);
      }
      switch (path) {
        case "/settings.madeup.json":
          return json({ api: API, login: LOGIN, live: LIVE });
        case "/oauth2/token":
          return exchange(form);
        case "/oauth2/revoke":
          good = undefined;
          return new Response(null, { status: 200 });
        case "/v1/startup":
          return signedIn
            ? json({
                user: { id: "madeup", name: "Sam Sample" },
                accounts: world.accounts.map((one) => ({
                  ...one,
                  ...(one.inbox.threads.length > world.most && {
                    inbox: firstOf(one.inbox.threads),
                  }),
                  counts: [...one.counts, ...countsOf(one.id)],
                  labels: labelsOf(one.id).map((label) => ({ id: label.id, name: label.name })),
                })),
                places,
                types: [],
                ...(world.starting.length > 0 && {
                  defaultRules: { version: world.startingVersion },
                }),
              })
            : json({ message: "Unauthorized" }, 401);
        default:
          return json({}, 404);
      }
    },
  };

  const sweepOf = (at: string) => world.accounts.find(({ id }) => id === at)?.inbox.threads ?? [];

  /** The newest is first. */
  function listOf(at: string, list: string): Thread[] {
    return [...sweepOf(at), ...(world.elsewhere.get(at) ?? [])]
      .filter((one) => belongs(one, list))
      .toSorted((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt));
  }

  function firstOf(all: Thread[]) {
    const { found, ...rest } = pageOf(all, null, world.most);
    return { threads: found, ...rest };
  }

  /** Of the lists but Sweep, whose count a test may give. */
  function countsOf(at: string): Count[] {
    return ["now", "listen", "desk", "think", "day", "unread"].map((list) => {
      const has = listOf(at, list);
      return { list, total: has.length, unread: has.filter(({ unread }) => unread).length };
    });
  }

  /** Those that aren't deleted. */
  const labelsOf = (at: string) =>
    (world.labels.get(at) ?? [])
      .filter(({ isDeleted }) => !isDeleted)
      .toSorted((a, b) => a.name.localeCompare(b.name));

  /** What core answers about labels as things. */
  function labelling(
    at: string,
    method: string,
    which: string | undefined,
    { name, id = which?.slice(1) }: Record<string, unknown>,
  ): Response {
    const all = world.labels.get(at) ?? [];
    if (which === undefined && method === "GET") {
      const labels = labelsOf(at).map((label) => {
        const has = listOf(at, label.id);
        return { ...label, total: has.length, unread: has.filter(({ unread }) => unread).length };
      });
      return json({ labels });
    }
    const had = all.find((one) => one.id === id);
    if (which !== undefined && !had) {
      return json({ error: { kind: "notFound" } }, 404);
    }
    const now: KeptLabel = {
      id: had?.id ?? `lb_made${all.length + 1}`,
      name: typeof name === "string" ? name : (had?.name ?? ""),
      isDeleted: method === "DELETE",
    };
    const taken = labelsOf(at).some(
      (one) => one.id !== now.id && one.name.toLowerCase() === now.name.toLowerCase(),
    );
    if (!now.isDeleted && taken) {
      return json({ error: { kind: "conflict", fields: [{ in: "body", name: "/name" }] } }, 409);
    }
    world.labels.set(at, [...all.filter((one) => one.id !== now.id), now]);
    return now.isDeleted
      ? new Response(null, { status: 204 })
      : json({ id: now.id, name: now.name, total: 0, unread: 0 });
  }

  const startingLists = () => ({
    version: world.startingVersion,
    lists: [...new Set(world.starting.map(({ when }) => when))].map((when) => ({
      when,
      rules: world.starting.filter((one) => one.when === when),
    })),
  });

  /** What core answers about rules. */
  function ruling(
    at: string,
    method: string,
    which: string | undefined,
    { position, from, ...wanted }: Record<string, unknown>,
  ): Response {
    const { lists = [{ when: "message.arrives", rules: [] }], afterEverything = [] } =
      world.rules.get(at) ?? {};
    if (method === "GET") {
      return json({ lists, afterEverything });
    }
    const had = lists.flatMap(({ rules }) => rules).find(({ id }) => id === which);
    if (which !== undefined && !had) {
      return json({ error: { kind: "notFound" } }, 404);
    }
    if (method === "POST") {
      const id = String(wanted["id"]);
      const field = { in: "body", name: "/id" };
      if (["you", "core", ...afterEverything.map((one) => one.id)].includes(id)) {
        const fields = [{ ...field, why: "reserved" }];
        return json({ error: { kind: "invalid", fields } }, 400);
      }
      if (lists.some(({ rules }) => rules.some((one) => one.id === id))) {
        return json({ error: { kind: "conflict", fields: [field] } }, 409);
      }
    }
    const now = { ...rule(String(wanted["id"])), ...had, ...wanted };
    const { id: source, rev } = record(from);
    const starting = world.starting.find(({ id }) => id === (source ?? now.from?.id));
    if (from !== undefined && starting?.rev !== rev) {
      const name = starting ? "/from/rev" : "/from/id";
      return json({ error: { kind: "invalid", fields: [{ in: "body", name }] } }, 400);
    }
    if (starting && (from !== undefined || wanted["steps"] !== undefined)) {
      const held = from === undefined ? now.from?.rev : starting.rev;
      const isSame = JSON.stringify(starting.steps) === JSON.stringify(now.steps);
      const edited = held !== starting.rev || !isSame;
      now.from = { id: starting.id, rev: held ?? 0, edited };
    }
    if (now.description === "") {
      delete now.description;
    }
    const { rules: all = [] } = lists.find(({ when }) => when === now.when) ?? {};
    const rest = all.filter(({ id }) => id !== now.id);
    const { before, after, at: end } = record(position);
    const beside = rest.findIndex(({ id }) => id === (before ?? after));
    if (position !== undefined && end === undefined && beside < 0) {
      const name = before === undefined ? "/position/after" : "/position/before";
      return json({ error: { kind: "invalid", fields: [{ in: "body", name }] } }, 400);
    }
    const place =
      position === undefined
        ? all.findIndex(({ id }) => id === now.id)
        : end === undefined
          ? beside + (after === undefined ? 0 : 1)
          : end === "first"
            ? 0
            : rest.length;
    const become = method === "DELETE" ? rest : rest.toSpliced(place, 0, now);
    world.rules.set(at, {
      lists: lists.map((list) => (list.when === now.when ? { ...list, rules: become } : list)),
      afterEverything,
    });
    return json(now);
  }

  /** What core answers about contacts. */
  function keeping(
    at: string,
    method: string,
    which: string | undefined,
    given: unknown,
    key: string,
  ): Response {
    const all = world.contacts.get(at) ?? [];
    const wanted = isContact(given) ? given : {};
    if (method === "GET") {
      return json({ contacts: all });
    }
    const had = all.find(({ id }) => id === (which ?? world.contactKeys.get(key)));
    if ((which !== undefined || world.contactKeys.has(key)) && !had) {
      return json({ error: { kind: "notFound" } }, 404);
    }
    const rest = all.filter((one) => one !== had);
    if (method === "DELETE") {
      world.contacts.set(at, rest);
      return json(had);
    }
    if (method === "POST" && had) {
      return json(had);
    }
    const { name = "", ...kept } = {
      id: `ct_made${world.contactChanges.length}`,
      labels: [],
      addresses: [],
      ...had,
      ...wanted,
    };
    const addresses = kept.addresses.map((one) => ({ ...one, value: one.value.toLowerCase() }));
    const known = [...labelsOf(at).map(({ id }) => id), ...(had?.labels ?? [])];
    const wrong = [
      ...addresses.flatMap(({ value }, nth) =>
        /^[^@\s]*@[^@\s]+\.[^@\s]+$/.test(value)
          ? []
          : [{ in: "body", name: `/addresses/${nth}`, why: "malformed" }],
      ),
      ...kept.labels.flatMap((id, nth) =>
        known.includes(id) ? [] : [{ in: "body", name: `/labels/${nth}`, why: "notThere" }],
      ),
    ];
    if (wrong.length > 0) {
      return json({ error: { kind: "invalidRequest", fields: wrong } }, 400);
    }
    const taken = addresses.flatMap(({ value }, nth) => {
      const by = rest.find((one) => one.addresses.some((its) => its.value === value));
      return by ? [{ in: "body", name: `/addresses/${nth}`, why: "taken", contact: by.id }] : [];
    });
    if (taken.length > 0) {
      return json({ error: { kind: "conflict", fields: taken } }, 409);
    }
    const now: Contact = { ...kept, addresses, ...(name !== "" && { name }) };
    world.contactKeys.set(key, now.id);
    world.contacts.set(
      at,
      [...rest, now].toSorted((a, b) => (orderOf(a) < orderOf(b) ? -1 : 1)),
    );
    return json(now);
  }

  const threadsOf = (at: string) => [...sweepOf(at), ...(world.elsewhere.get(at) ?? [])];

  /** Marks single messages, as core does. */
  function mark(at: string, { thread: id, messages: wanted, read }: MessagesChange): Response {
    const known = world.reads.get(id);
    const those = known?.messages.filter((one) => wanted.includes(one.id)) ?? [];
    if (!known || those.length < wanted.length) {
      return json({ error: { kind: "notFound" } }, 404);
    }
    if (those.some(({ direction }) => direction === "out")) {
      return json({ error: { kind: "invalid" } }, 400);
    }
    const now = known.messages.map((one) => (those.includes(one) ? { ...one, read } : one));
    const before = threadsOf(at).find((each) => each.id === id) ?? known.thread;
    return json({ thread: put(at, { ...before, unread: now.some(isUnread) }, now) });
  }

  /** Changes a thread wherever it is, as core does. */
  function modify(at: string, change: ThreadChange) {
    const { id, place, read, putOn = [], takeOff = [], arrived = -1, timer, clearTimer } = change;
    const known = world.reads.get(id);
    const before = threadsOf(at).find((each) => each.id === id) ?? known?.thread;
    if (!before) {
      return { id, problem: "notFound" };
    }
    // Without `arrived` it isn't moved either.
    if (place !== undefined && before.arrived > arrived) {
      return { id, thread: before, problem: "conflict" };
    }
    const kept = before.labels.filter((one) => !takeOff.includes(one.id));
    const more = putOn.filter((one) => !kept.some((had) => had.id === one));
    const labels = [...kept, ...on(...more).labels];
    if (labels.filter((one) => isOwnLabel(one.id)).length > 9) {
      return { id, thread: before, problem: "tooManyLabels" };
    }
    const marked =
      known && read !== undefined && marking(known.messages, read, before.arrived - arrived);
    const unread = marked ? marked.some(isUnread) : read === undefined ? before.unread : !read;
    const { timer: had, ...rest } = before;
    const isCleared = clearTimer || (place !== undefined && place !== before.place);
    const set = timer
      ? { at: new Date(timer.at).toISOString(), by: "you", values: timer.values ?? {} }
      : !isCleared && had;
    const now = {
      ...rest,
      ...(set && { timer: set }),
      labels,
      place: place ?? before.place,
      unread,
    };
    if (world.archivedIsRead && place === "archive" && before.place !== place) {
      const all = (marked || known?.messages)?.map((one) => ({ ...one, read: true }));
      return { id, thread: put(at, { ...now, unread: false }, all) };
    }
    return { id, thread: put(at, now, marked || known?.messages) };
  }

  /** Keeps a thread as it is now, wherever it is. */
  function put(at: string, now: Thread, messagesNow: Message[] | undefined): Thread {
    const { id } = now;
    const known = world.reads.get(id);
    if (known && messagesNow) {
      world.reads.set(id, { ...known, thread: now, messages: messagesNow });
    }
    const after = threadsOf(at).map((each) => (each.id === id ? now : each));
    world.elsewhere.set(
      at,
      after.filter((one) => one.place !== "inbox"),
    );
    const sweep = after
      .filter((one) => one.place === "inbox")
      .toSorted((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt));
    const unread = sweep.filter((each) => each.unread).length;
    world.accounts = world.accounts.map((one) =>
      one.id === at ? account({ ...one, unread, threads: sweep, more: one.inbox.more }) : one,
    );
    return now;
  }

  function exchange(form: URLSearchParams): Response {
    if (form.get("grant_type") === "refresh_token" && form.get("refresh_token") !== good) {
      return json({ error: "invalid_grant" }, 400);
    }
    return json(grant());
  }

  function grant() {
    count += 1;
    good = `refresh-${count}`;
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: LOGIN.issuer,
      aud: LOGIN.clientId,
      sub: "madeup",
      iat: now,
      exp: now + 900,
      nonce: world.nonce,
      ...world.claims,
    };
    const id = `${base64url({ alg: "RS256" })}.${base64url(claims)}.c2lnbmF0dXJl`;
    const access = `secret-access-${count}`;
    tokens.push(access, id);
    return {
      access_token: access,
      id_token: id,
      refresh_token: good,
      token_type: "Bearer",
      expires_in: world.lifetime,
    };
  }

  return world;
}
