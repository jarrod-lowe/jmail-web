import { expect, test, vi } from "vitest";
import {
  Busy,
  Limited,
  IdTaken,
  NameTaken,
  NoAccount,
  NotThere,
  openCore,
  TooMany,
  Unsure,
  Wrong,
} from "./core";
import { account, API, message, places, ruleParts, startingRule, thread } from "./fakes";

const refuse = () => new Response(null, { status: 401 });
const accounts = [account({ threads: [thread(), thread({ people: [], preview: "" })] })];
const answer = () => Response.json({ accounts, places });

/** Core gives these answers, one after the other. */
function core(...answers: (() => Response)[]) {
  const get = vi.fn<typeof fetch>(async () => answers.shift()?.() ?? Response.error());
  const token = vi.fn<(refused?: string) => Promise<string>>(async (refused) =>
    refused === undefined ? "one" : "two",
  );
  const opened = openCore(API, token, get);
  return { get, token, opened, ask: opened.startup };
}

const sent = (call: Parameters<typeof fetch> | undefined) =>
  new Headers(call?.[1]?.headers).get("authorization");

test("core gives the accounts and their inboxes, and the places", async () => {
  const { get, ask } = core(answer);
  expect(await ask()).toEqual({ accounts, places, startingVersion: undefined });
  expect(get.mock.calls[0]?.[0]).toBe(`${API}/v1/startup`);
  expect(sent(get.mock.calls[0])).toBe("Bearer one");
});

test("a 401 renews the token once, and tries again", async () => {
  const { get, token, ask } = core(refuse, answer);
  expect(await ask()).toEqual({ accounts, places });
  expect(token.mock.calls).toEqual([[], ["one"]]);
  expect(sent(get.mock.calls[1])).toBe("Bearer two");
});

test("a second 401 is an error, and not another try", async () => {
  const { get, ask } = core(refuse, refuse, answer);
  await expect(ask()).rejects.toThrow("401");
  expect(get).toHaveBeenCalledTimes(2);
});

test.each<[string, () => Response]>([
  ["a 403", () => Response.json({ error: { kind: "forbidden" } }, { status: 403 })],
  ["an empty list", () => Response.json({ accounts: [], places })],
])("%s says that this login has no account", async (_name, given) => {
  await expect(core(given).ask()).rejects.toBeInstanceOf(NoAccount);
});

const withThread = (changes: object) => ({
  places,
  accounts: [{ ...account(), inbox: { threads: [{ ...thread(), ...changes }], more: false } }],
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no accounts", { places }],
  ["no places", { accounts }],
  ["a place that may be moved to", { accounts, places: [{ id: "now" }] }],
  ["a thread that is nowhere", withThread({ place: undefined })],
  ["a thread whose labels are missing", withThread({ labels: undefined })],
  ["a label with no name", { places, accounts: [{ ...account(), labels: [{ id: "lb_a" }] }] }],
  ["an account that is nothing", { places, accounts: [null] }],
  ["an account with no inbox", { places, accounts: [{ ...account(), inbox: undefined }] }],
  ["an account with no channel", { places, accounts: [{ ...account(), liveChannel: undefined }] }],
  ["an account with no counts", { places, accounts: [{ ...account(), counts: undefined }] }],
  ["a count of nothing", { places, accounts: [{ ...account(), counts: [{ list: "inbox" }] }] }],
  ["an account with no time zone", { places, accounts: [{ ...account(), timeZone: undefined }] }],
  ["an account with no days", { places, accounts: [{ ...account(), dayStartsAt: "7" }] }],
  ["a thread whose timer is for no time", withThread({ timer: { at: "soon", values: {} } })],
  ["a thread whose timer has no values", withThread({ timer: { at: "2027-01-08T18:00:00Z" } })],
  ["a thread with no subject", withThread({ subject: undefined })],
  ["a thread at no time", withThread({ lastAt: "soon" })],
  ["a thread whose people are no list", withThread({ people: {} })],
  ["a person with no address", withThread({ people: [{ kind: "madeup" }] })],
  ["a person whose name is no text", withThread({ people: [{ value: "a", name: {} }] })],
])("an answer with %s is an error", async (_name, given) => {
  await expect(core(() => Response.json(given)).ask()).rejects.toThrow("core");
});

test("a 500 is an error", async () => {
  await expect(core(() => new Response(null, { status: 500 })).ask()).rejects.toThrow("core");
});

test("core gives a list of an account", async () => {
  const page = { threads: [thread({ place: "desk" })], more: true };
  const { get, opened } = core(() => Response.json(page));
  expect(await opened.list("home", "desk")).toEqual(page);
  expect(get.mock.calls[0]?.[0]).toBe(`${API}/v1/accounts/home/threads?list=desk`);
});

test("a list that isn't as it should be is an error", async () => {
  const { opened } = core(() => Response.json({ threads: [] }));
  await expect(opened.list("home", "desk")).rejects.toThrow("core");
});

const read = () => ({
  thread: thread(),
  messages: [message(), message({ content: { version: "1", leftOut: true } })],
  more: false,
});
const askThread = (given: unknown) => core(() => Response.json(given)).opened.thread("home", "abc");

test("core gives a thread, with what some of its messages say", async () => {
  const given = read();
  const { get, opened } = core(() => Response.json(given));
  expect(await opened.thread("home", "abc")).toEqual(given);
  expect(get.mock.calls[0]?.[0]).toBe(`${API}/v1/accounts/home/threads/abc?content=auto`);
  expect(sent(get.mock.calls[0])).toBe("Bearer one");
});

test("core gives what one message says, after a renewal too", async () => {
  const { get, opened } = core(refuse, () => Response.json({ text: "Hi", html: "<p>Hi</p>" }));
  const one = message({ id: "abc", content: { version: "12" } });
  expect(await opened.body("home", one)).toEqual({ text: "Hi", html: "<p>Hi</p>" });
  expect(get.mock.calls.map(([address]) => address)).toEqual(
    Array(2).fill(`${API}/v1/accounts/home/messages/abc/content/12`),
  );
});

test.each([400, 404])("a %i for a thread says that it isn't there", async (status) => {
  const { opened } = core(() => new Response(null, { status }));
  await expect(opened.thread("home", "abc")).rejects.toBeInstanceOf(NotThere);
});

test.each([
  [400, false],
  [404, true],
])("a %i for links says that it isn't there: %s", async (status, gone) => {
  const { opened } = core(() => new Response(null, { status }));
  const error: unknown = await opened.links("home", "abc", ["a"]).catch((given: unknown) => given);
  expect(error).toBeInstanceOf(Error);
  expect(error instanceof NotThere).toBe(gone);
});

const withMessage = (changes: object) => ({
  ...read(),
  messages: [{ ...message(), ...changes }],
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no thread", { ...read(), thread: undefined }],
  ["no messages", { ...read(), messages: undefined }],
  ["nothing about older ones", { ...read(), more: undefined }],
  ["a message at no time", withMessage({ sortAt: "soon" })],
  ["a message that came from nowhere", withMessage({ direction: "sideways" })],
  ["a message that may be suspect", withMessage({ suspect: undefined })],
  ["a message whose sender may be sure", withMessage({ senderVerified: undefined })],
  ["a message with no content", withMessage({ content: undefined })],
  ["a body that is no text", withMessage({ content: { version: "1", body: { text: {} } } })],
  [
    "HTML that is no text",
    withMessage({ content: { version: "1", body: { text: "", html: {} } } }),
  ],
  ["a participant with no address", withMessage({ participants: [{ role: "from" }] })],
  ["addresses that are no texts", withMessage({ deliveredTo: [1] })],
  ["a file that is nothing", withMessage({ files: [null] })],
  ["a file with no ID", withMessage({ files: [{ role: "raw", mediaType: "a/b", size: 1 }] })],
  ["a file of no size", withMessage({ files: [{ id: "a", role: "raw", mediaType: "a/b" }] })],
  [
    "a file whose name is no text",
    withMessage({ files: [{ id: "a", role: "raw", mediaType: "a/b", size: 1, name: 1 }] }),
  ],
])("a thread with %s is an error", async (_name, given) => {
  await expect(askThread(given)).rejects.toThrow("core");
});

test("a body with no text is an error", async () => {
  const { opened } = core(() => Response.json({ html: "<p>Hi</p>" }));
  await expect(opened.body("home", message())).rejects.toThrow("core");
});

const linked = (file: string, more: object = { url: `https://files.example.com/${file}` }) => ({
  message: "abc",
  file,
  ...more,
});
const answerLinks = (...files: unknown[]) =>
  core(() => Response.json({ files, expiresAt: "2026-12-30T00:25:00Z" }));

test("core gives links to files, and none for one that is gone, after a renewal too", async () => {
  const { get, opened } = core(refuse, () =>
    Response.json({ files: [linked("a"), linked("b", { problem: "notFound" }), linked("c")] }),
  );
  expect(await opened.links("home", "abc", ["a", "b", "c"])).toEqual([
    "https://files.example.com/a",
    undefined,
    "https://files.example.com/c",
  ]);
  expect(get).toHaveBeenCalledTimes(2);
  for (const [address, init] of get.mock.calls) {
    expect(address).toBe(`${API}/v1/accounts/home/files:link`);
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(init?.body).toBe(
      JSON.stringify({ files: ["a", "b", "c"].map((file) => ({ message: "abc", file })) }),
    );
  }
  expect(sent(get.mock.calls[1])).toBe("Bearer two");
});

test("more than 50 files take more than one call, and none take none", async () => {
  const files = Array.from({ length: 101 }, (_, place) => `f${place}`);
  const some = (from: number, to: number) => () =>
    Response.json({ files: files.slice(from, to).map((file) => linked(file)) });
  const { get, opened } = core(some(0, 50), some(50, 100), some(100, 101));
  expect(await opened.links("home", "abc", files)).toEqual(
    files.map((file) => `https://files.example.com/${file}`),
  );
  expect(get).toHaveBeenCalledTimes(3);
  expect(await opened.links("home", "abc", [])).toEqual([]);
  expect(get).toHaveBeenCalledTimes(3);
});

test.each<[string, unknown[]]>([
  ["nothing", []],
  ["too many", [linked("a"), linked("a")]],
  ["another file", [linked("b")]],
  ["another message's file", [{ ...linked("a"), message: "abd" }]],
  ["neither a link nor a problem", [linked("a", {})]],
  ["a link that isn't https", [linked("a", { url: "http://files.example.com/a" })]],
  ["a script", [linked("a", { url: "javascript:alert(1)" })]],
  ["a link that is no address", [linked("a", { url: "a" })]],
  ["a link to every host", [linked("a", { url: "https://*/a" })]],
  ["a link that would change the frame's limits", [linked("a", { url: "https://a;b/a" })]],
])("links with %s are an error", async (_name, files) => {
  await expect(answerLinks(...files).opened.links("home", "abc", ["a"])).rejects.toThrow("core");
});

const answered = (changes: object = {}) => ({
  threads: [{ id: "abc", thread: thread({ id: "abc" }), ...changes }],
});
const change = { id: "abc", read: true, arrived: 1 };
const modified = (given: unknown) => () => Response.json(given);
const keys = (get: ReturnType<typeof core>["get"]) =>
  get.mock.calls.map(([, init]) => new Headers(init?.headers).get("idempotency-key"));

test("a change goes to core with a key of its own, and gives the thread as it is now", async () => {
  const given = answered();
  const { get, opened } = core(modified(given), modified(given));
  expect(await opened.modify("home", [change])).toEqual(given.threads);
  const [address, init] = get.mock.calls[0] ?? [];
  expect(address).toBe(`${API}/v1/accounts/home/threads:modify`);
  expect(init?.method).toBe("POST");
  expect(init?.body).toBe(JSON.stringify({ threads: [change] }));
  expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  await opened.modify("home", [change]);
  const [first, second] = keys(get);
  expect(first).toMatch(/^[\da-f-]{36}$/);
  expect(second).not.toBe(first);
});

test("what is only asked for has no key, and no content", async () => {
  const { get, ask } = core(answer);
  await ask();
  const [, init] = get.mock.calls[0] ?? [];
  expect(init?.method).toBeUndefined();
  expect(Object.keys(init?.headers ?? {})).toEqual(["Authorization"]);
});

const lost = () => {
  throw new TypeError("no network");
};
const failing = () => new Response(null, { status: 503 });

test.each<[string, (() => Response)[], number]>([
  ["a 401, with a new token", [refuse], 2],
  ["no answer", [lost], 2],
  ["an answer that is cut off", [() => new Response('{"threads":[')], 2],
  ["an error in the 500s", [failing], 2],
  ["no answer and then a 401", [lost, refuse], 3],
])("a change is sent again with the same key after %s", async (_name, before, times) => {
  const { get, opened } = core(...before, modified(answered()));
  expect((await opened.modify("home", [change])).map(({ id }) => id)).toEqual(["abc"]);
  expect(get).toHaveBeenCalledTimes(times);
  expect(new Set(keys(get)).size).toBe(1);
});

test("a change that gets no answer twice is an error", async () => {
  const { get, opened } = core(lost, failing, modified(answered()));
  await expect(opened.modify("home", [change])).rejects.toThrow("503");
  expect(get).toHaveBeenCalledTimes(2);
});

test.each([400, 404, 409, 429])(
  "a change that core refuses with a %i isn't sent again",
  async (status) => {
    const { get, opened } = core(() => new Response(null, { status }));
    await expect(opened.modify("home", [change])).rejects.toThrow(String(status));
    expect(get).toHaveBeenCalledTimes(1);
  },
);

test("a 400 for a change is a fault of the app, and doesn't say that something isn't there", async () => {
  const { opened } = core(() => new Response(null, { status: 400 }));
  await expect(opened.modify("home", [change])).rejects.not.toBeInstanceOf(NotThere);
});

test("a 403 for a change says that this login has no account", async () => {
  const { opened } = core(() => new Response(null, { status: 403 }));
  await expect(opened.modify("home", [change])).rejects.toBeInstanceOf(NoAccount);
});

test("a login that has ended isn't tried again", async () => {
  const token = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("ended"));
  await expect(
    openCore(API, token, vi.fn<typeof fetch>()).modify("home", [change]),
  ).rejects.toThrow("ended");
  expect(token).toHaveBeenCalledTimes(1);
});

test("a move goes to core as it is, and core can refuse it with the thread as it is now", async () => {
  const given = answered({ problem: "conflict" });
  const { get, opened } = core(modified(given));
  const move = { id: "abc", place: "desk", arrived: 1 };
  expect(await opened.modify("home", [move])).toEqual(given.threads);
  expect(get.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ threads: [move] }));
});

test("core can say why a thread didn't change", async () => {
  const gone = { id: "abc", problem: "notFound" };
  const { opened } = core(modified({ threads: [gone] }));
  expect(await opened.modify("home", [change])).toEqual([gone]);
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no result", { threads: [] }],
  ["another thread", answered({ id: "xyz" })],
  ["the content of another thread", answered({ thread: thread({ id: "xyz" }) })],
  ["a thread that is nothing", answered({ thread: null })],
  ["neither a thread nor a problem", answered({ thread: undefined })],
  ["a problem that is no text", answered({ problem: 1 })],
])("an answer to a change with %s is an error", async (_name, given) => {
  await expect(core(modified(given)).opened.modify("home", [change])).rejects.toThrow("core");
});

const said = (kind: string, ...names: string[]) =>
  Response.json(
    { error: { kind, fields: names.map((name) => ({ in: "body", name })) } },
    { status: 409 },
  );

test("many threads change in one request, and the answers are in its order", async () => {
  const two = { threads: ["one", "two"].map((id) => ({ id, thread: thread({ id }) })) };
  const wanted = ["one", "two"].map((id) => ({
    id,
    putOn: ["lb_a"],
    takeOff: ["flagged"],
    arrived: 1,
  }));
  const { get, opened } = core(modified(two), modified({ threads: two.threads.toReversed() }));
  expect(await opened.modify("home", wanted)).toEqual(two.threads);
  expect(get.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ threads: wanted }));
  await expect(opened.modify("home", wanted)).rejects.toThrow("core");
});

test("a change that others got in the way of is sent again with the same key, which does the rest", async () => {
  const { get, opened } = core(() => said("conflict"), modified(answered()));
  await opened.modify("home", [change]);
  expect(get).toHaveBeenCalledTimes(2);
  expect(new Set(keys(get)).size).toBe(1);
});

test("many threads are sent up to three times, with the same key and body, as each time core does more", async () => {
  const two = { threads: ["one", "two"].map((id) => ({ id, thread: thread({ id }) })) };
  const wanted = ["one", "two"].map((id) => ({ id, read: true, arrived: 1 }));
  const { get, opened } = core(() => said("conflict"), lost, modified(two));
  expect(await opened.modify("home", wanted)).toEqual(two.threads);
  expect(get).toHaveBeenCalledTimes(3);
  expect(new Set(keys(get)).size).toBe(1);
  expect(new Set(get.mock.calls.map(([, init]) => init?.body)).size).toBe(1);
  const never = core(failing, failing, failing, modified(two));
  await expect(never.opened.modify("home", wanted)).rejects.toThrow("503");
});

const now = { thread: thread({ id: "abc" }) };

test("messages are marked with a key of their own, and core gives the thread", async () => {
  const { get, opened } = core(() => said("conflict"), modified(now));
  expect(await opened.mark("home", "abc", ["one", "two"], false)).toEqual(now.thread);
  const [address, init] = get.mock.calls[0] ?? [];
  expect(address).toBe(`${API}/v1/accounts/home/messages:modify`);
  expect(init?.body).toBe(JSON.stringify({ thread: "abc", messages: ["one", "two"], read: false }));
  expect(get).toHaveBeenCalledTimes(2);
  expect(new Set(keys(get)).size).toBe(1);
});

test("more than 100 messages take more than one call, one after the other", async () => {
  const ids = Array.from({ length: 101 }, (_, nth) => `m${nth}`);
  const last = { thread: thread({ id: "abc", unread: true }) };
  const { get, opened } = core(modified(now), modified(last));
  expect(await opened.mark("home", "abc", ids, true)).toEqual(last.thread);
  expect(get.mock.calls.map(([, init]) => init?.body)).toEqual(
    [ids.slice(0, 100), ids.slice(100)].map((messages) =>
      JSON.stringify({ thread: "abc", messages, read: true }),
    ),
  );
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["another thread", { thread: thread({ id: "xyz" }) }],
])("an answer to a mark with %s is an error", async (_name, given) => {
  await expect(core(modified(given)).opened.mark("home", "abc", ["one"], true)).rejects.toThrow(
    "core",
  );
});

const HOUSE = { id: "lb_a", name: "House", total: 9, unread: 1 };
type Call = (opened: ReturnType<typeof openCore>) => Promise<unknown>;

test.each<[string, Call, string, string | undefined, unknown, boolean]>([
  ["listed", (one) => one.labels("home"), "labels", undefined, undefined, false],
  ["made", (one) => one.createLabel("home", "House"), "labels", "POST", { name: "House" }, true],
  [
    "renamed",
    (one) => one.renameLabel("home", "lb_a", "Home"),
    "labels/lb_a",
    "PATCH",
    { name: "Home" },
    false,
  ],
  ["deleted", (one) => one.deleteLabel("home", "lb_a"), "labels/lb_a", "DELETE", undefined, false],
  [
    "restored",
    (one) => one.restoreLabel("home", "lb_a"),
    "labels:restore",
    "POST",
    { id: "lb_a" },
    false,
  ],
])("a label is %s", async (what, call, path, method, body, hasKey) => {
  const { get, opened } = core(() =>
    what === "deleted"
      ? new Response(null, { status: 204 })
      : Response.json(what === "listed" ? { labels: [HOUSE] } : HOUSE),
  );
  expect(await call(opened)).toEqual(
    { listed: [HOUSE], deleted: undefined }[what] ?? (what === "deleted" ? undefined : HOUSE),
  );
  const [address, init] = get.mock.calls[0] ?? [];
  expect([address, init?.method]).toEqual([`${API}/v1/accounts/home/${path}`, method]);
  expect(init?.body).toBe(body === undefined ? undefined : JSON.stringify(body));
  expect(typeof keys(get)[0] === "string").toBe(hasKey);
});

test.each<[string, () => Response, object]>([
  ["the name is taken", () => said("conflict", "/name"), NameTaken],
  ["the ID is taken", () => said("conflict", "/id"), IdTaken],
  ["there are too many", () => said("overQuota"), TooMany],
  ["the name is wrong", () => new Response(null, { status: 400 }), Wrong],
  ["there is no such label", () => new Response(null, { status: 404 }), NotThere],
])("core refuses a label once if %s", async (_name, give, kind) => {
  const { get, opened } = core(give, give);
  await expect(opened.renameLabel("home", "lb_a", "Home")).rejects.toBeInstanceOf(kind);
  expect(get).toHaveBeenCalledTimes(1);
});

test("a label is changed again after no answer, or if others got in the way", async () => {
  const { get, opened } = core(lost, () => new Response(null, { status: 204 }));
  await opened.deleteLabel("home", "lb_a");
  const other = core(
    () => said("conflict"),
    () => said("conflict"),
  );
  await expect(other.opened.restoreLabel("home", "lb_a")).rejects.toBeInstanceOf(Busy);
  expect([get, other.get].map((one) => one.mock.calls.length)).toEqual([2, 2]);
});

test.each<[string, Call, unknown]>([
  ["no labels", (one) => one.labels("home"), {}],
  [
    "a label with no count",
    (one) => one.labels("home"),
    { labels: [{ id: "lb_a", name: "House" }] },
  ],
  ["a label with no name", (one) => one.createLabel("home", "House"), { id: "lb_a" }],
])("an answer with %s is an error", async (_name, call, given) => {
  await expect(call(core(() => Response.json(given)).opened)).rejects.toThrow("core");
});

const RULE = { id: "join", when: "message.arrives", name: "Join", enabled: true, steps: [] };
const RULES = { lists: [{ when: "message.arrives", rules: [RULE] }], afterEverything: [] };
const position = { at: "first" } as const;
const how = ([address, init]: Parameters<typeof fetch>): unknown[] => [
  init?.method ?? "GET",
  typeof address === "string" && address.replace(`${API}/v1/accounts/home/`, ""),
  typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
];

test("rules are listed, made, changed and deleted", async () => {
  const given = () => Response.json(RULE);
  const { opened, get } = core(() => Response.json(RULES), given, given, given);
  expect(await opened.rules("home")).toEqual(RULES);
  expect(await opened.createRule("home", { ...RULE, position })).toEqual(RULE);
  expect(await opened.changeRule("home", "join", { enabled: false })).toEqual(RULE);
  expect(await opened.deleteRule("home", "join")).toEqual(RULE);
  expect(get.mock.calls.map(how)).toEqual([
    ["GET", "rules", undefined],
    ["POST", "rules", { ...RULE, position }],
    ["PATCH", "rules/join", { enabled: false }],
    ["DELETE", "rules/join", undefined],
  ]);
});

test("a rule is made with one key, however often it is sent", async () => {
  const { opened, get } = core(
    () => new Response(null, { status: 500 }),
    () => Response.json(RULE),
  );
  await opened.createRule("home", { ...RULE, position });
  const [one, other] = get.mock.calls.map((call) =>
    new Headers(call[1]?.headers).get("idempotency-key"),
  );
  expect(one).toBeTruthy();
  expect(other).toBe(one);
});

test("a rule that is gone counts as deleted, as the first of two calls may have done it", async () => {
  const { opened } = core(
    () => new Response(null, { status: 500 }),
    () => new Response(null, { status: 404 }),
  );
  expect(await opened.deleteRule("home", "join")).toBeUndefined();
});

test("a rule that core refuses says where it is wrong", async () => {
  const error = { kind: "invalid", fields: [{ in: "body", name: "/from/rev", why: "notCurrent" }] };
  const { opened } = core(() => Response.json({ error }, { status: 400 }));
  await expect(opened.createRule("home", { ...RULE, position })).rejects.toMatchObject({
    mistakes: [{ at: "/from/rev", why: "notCurrent" }],
  });
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no lists", { afterEverything: [] }],
  ["none of core's own", { lists: [] }],
  ["a rule with no name", { ...RULES, afterEverything: [{ ...RULE, name: undefined }] }],
  ["a rule with no steps", { ...RULES, afterEverything: [{ ...RULE, steps: undefined }] }],
  ["a rule from nowhere", { ...RULES, afterEverything: [{ ...RULE, from: {} }] }],
])("rules with %s are an error", async (_name, given) => {
  await expect(core(() => Response.json(given)).opened.rules("home")).rejects.toThrow(
    "isn't as its document says",
  );
});

test("what a rule can be made of is asked for in a language, and can have more in it", async () => {
  const given = {
    ...ruleParts(),
    moons: [1],
    kinds: [{ kind: "moon", compare: [], refs: [], phases: 8 }],
  };
  const { opened, get } = core(() => Response.json(given));
  expect(await opened.ruleParts("en-NZ")).toEqual(given);
  expect(get.mock.calls.map(([address]) => address)).toEqual([`${API}/v1/rule-parts?lang=en-NZ`]);
});

test.each<[string, object]>([
  ["no trigger", { trigger: undefined }],
  ["a kind of step with no name", { steps: [{ id: "run" }] }],
  ["an event that gives nothing", { events: [{ id: "message.arrives", name: "Message arrives" }] }],
  ["a module that takes nothing", { modules: [{ id: "message", name: "Message", gives: [] }] }],
  [
    "an argument with no name",
    { actions: [{ id: "a", name: "A", gives: [], takes: [{ key: "b", kind: "text" }] }] },
  ],
  [
    "no list of what an argument can't be called",
    {
      actions: [{ id: "a", name: "A", gives: [], takes: [], takesOwn: { kind: "value", most: 2 } }],
    },
  ],
  [
    "no number of how many more arguments there can be",
    {
      actions: [
        { id: "a", name: "A", gives: [], takes: [], takesOwn: { kind: "value", notNamed: [] } },
      ],
    },
  ],
  [
    "a wrong kind for values of a rule's own",
    { modules: [{ id: "a", name: "A", gives: [], takes: [], givesOwn: 1 }] },
  ],
  ["no comparisons", { comparisons: undefined }],
  ["a comparison that doesn't say if it takes values", { comparisons: [{ id: "is", name: "is" }] }],
  [
    "a place with no name",
    { kinds: [{ kind: "place", compare: [], refs: [], written: { ids: [{ id: "now" }] } }] },
  ],
  ["a kind that nothing can be", { kinds: [{ kind: "place", compare: [] }] }],
  ["no limits", { limits: undefined }],
])("names with %s are an error", async (_name, broken) => {
  const given = { ...ruleParts(), ...broken };
  await expect(core(() => Response.json(given)).opened.ruleParts("en")).rejects.toThrow(
    "isn't as its document says",
  );
});

test("the starting rules come with their versions", async () => {
  const given = { version: "a1", lists: [{ when: "time.comes", rules: [startingRule("join")] }] };
  const { opened, get } = core(() => Response.json(given));
  expect(await opened.startingRules()).toEqual(given);
  expect(get.mock.calls.map(([address]) => address)).toEqual([`${API}/v1/default-rules`]);
});

test.each<[string, object]>([
  ["no version", { version: undefined }],
  [
    "a rule with no version",
    { lists: [{ when: "time.comes", rules: [{ ...startingRule("a"), rev: undefined }] }] },
  ],
  ["a list for nothing", { lists: [{ rules: [] }] }],
])("starting rules with %s are an error", async (_name, broken) => {
  const given = { version: "a1", lists: [], ...broken };
  await expect(core(() => Response.json(given)).opened.startingRules()).rejects.toThrow(
    "isn't as its document says",
  );
});

const found = (changes: object = {}) => ({
  results: [{ thread: thread(), messages: ["abc"], foundBy: ["words", "meaning"] }],
  searchedByMeaning: true,
  ...changes,
});

test("what is searched for is in the body, and never in an address", async () => {
  const { get, opened } = core(refuse, () => Response.json(found()));
  expect((await opened.search("home", { text: "roof quote" })).results[0]?.messages).toEqual([
    "abc",
  ]);
  expect(get).toHaveBeenCalledTimes(2);
  const [address, init] = get.mock.calls[1] ?? [];
  expect(address).toBe(`${API}/v1/accounts/home/search`);
  expect([init?.method, init?.body]).toEqual(["POST", '{"text":"roof quote"}']);
});

test.each<[string, () => Response]>([
  ["a 500", () => new Response(null, { status: 500 })],
  ["no answer", () => Response.error()],
])("a search that gets %s isn't sent again, as each one costs", async (_name, given) => {
  const { get, opened } = core(given);
  await expect(opened.search("home", { text: "roof" })).rejects.toThrow(/core|JSON/);
  expect(get).toHaveBeenCalledTimes(1);
});

test("a search with no network may have been done, and isn't sent again either", async () => {
  const get = vi.fn<typeof fetch>(async () => {
    throw new TypeError("no network");
  });
  const { search } = openCore(API, async () => "one", get);
  await expect(search("home", { text: "roof" })).rejects.toBeInstanceOf(Unsure);
  expect(get).toHaveBeenCalledTimes(1);
});

const limited = (body: object, after?: string) =>
  Response.json(body, {
    status: 429,
    headers: after === undefined ? {} : { "retry-after": after },
  });
const LIMIT = { error: { kind: "rateLimited" } };

test.each<[string, string | undefined, string | undefined]>([
  ["when core says so", "1200", "2027-01-01T01:00:00.000Z"],
  ["at an unknown time without that", undefined, undefined],
  ["at an unknown time if it is no number", "soon", undefined],
])("after too many searches there can be more %s", async (_name, after, until) => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T00:40:00Z") });
  const { opened } = core(() => limited(LIMIT, after));
  const error = await opened.search("home", { text: "roof" }).catch((why: unknown) => why);
  vi.useRealTimers();
  expect(error).toBeInstanceOf(Limited);
  expect(error instanceof Limited && error.until?.toISOString()).toBe(until);
});

test("a 429 that isn't from core says nothing of the user's own limit", async () => {
  const { opened } = core(() => limited({ message: "Too Many Requests" }));
  const error = await opened.search("home", { text: "roof" }).catch((why: unknown) => why);
  expect(error).not.toBeInstanceOf(Limited);
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no results", found({ results: undefined })],
  ["no word on how it searched", found({ searchedByMeaning: undefined })],
  ["no time in what it is complete to", found({ completeBackTo: "then" })],
  ["a result with no thread", found({ results: [{ messages: ["abc"], foundBy: [] }] })],
  ["a result with no message", found({ results: [{ thread: thread(), foundBy: [] }] })],
  ["a result that says no reason", found({ results: [{ thread: thread(), messages: [] }] })],
])("a search that gives %s is an error", async (_name, given) => {
  await expect(
    core(() => Response.json(given)).opened.search("home", { text: "roof" }),
  ).rejects.toThrow("isn't as its document says");
});

test.each([
  ["a1", { version: "a1" }],
  [undefined, undefined],
  [undefined, { version: 5 }],
])(
  "the version of the starting rules is %s if core says %j",
  async (startingVersion, defaultRules) => {
    const { ask } = core(() => Response.json({ accounts, places, defaultRules }));
    expect(await ask()).toEqual({ accounts, places, startingVersion });
  },
);

const AROHA = {
  id: "ct_aroha",
  name: "Aroha",
  addresses: [{ kind: "email", value: "aroha@fernbank.example" }],
  labels: ["lb_a"],
} as const;
const NEW = { name: "Aroha", addresses: [...AROHA.addresses], labels: ["lb_a"] };

test("contacts are listed, added, changed and deleted", async () => {
  const { get, opened } = core(
    () => Response.json({ contacts: [AROHA] }),
    ...[1, 2, 3].map(() => () => Response.json(AROHA)),
    () => said("notFound"),
  );
  expect(await opened.contacts("home")).toEqual([AROHA]);
  expect(await opened.createContact("home", NEW, "madeup")).toEqual(AROHA);
  expect(await opened.changeContact("home", "ct_aroha", { name: "" })).toEqual(AROHA);
  expect(await opened.deleteContact("home", "ct_aroha")).toEqual(AROHA);
  expect(get.mock.calls.map(how)).toEqual([
    ["GET", "contacts", undefined],
    ["POST", "contacts", NEW],
    ["PATCH", "contacts/ct_aroha", { name: "" }],
    ["DELETE", "contacts/ct_aroha", undefined],
  ]);
  expect(keys(get)).toEqual([null, "madeup", null, null]);
});

test("a contact is added again with the same key after no answer", async () => {
  const { get, opened } = core(lost, () => Response.json(AROHA));
  await opened.createContact("home", NEW, "madeup");
  expect(keys(get)).toEqual(["madeup", "madeup"]);
});

test("a contact that was gone already is deleted", async () => {
  const { opened } = core(lost, () => new Response(null, { status: 404 }));
  expect(await opened.deleteContact("home", "ct_aroha")).toBeUndefined();
});

test("core says which contact has an address", async () => {
  const fields = [{ in: "body", name: "/addresses/0", why: "taken", contact: "ct_aroha" }];
  const { opened } = core(() =>
    Response.json({ error: { kind: "conflict", fields } }, { status: 409 }),
  );
  const refused = opened.createContact("home", NEW, "madeup");
  await expect(refused).rejects.toBeInstanceOf(Wrong);
  await expect(refused).rejects.toMatchObject({
    mistakes: [{ at: "/addresses/0", why: "taken", contact: "ct_aroha" }],
  });
});

test.each([
  {},
  { contacts: [{ ...AROHA, id: undefined }] },
  { contacts: [{ ...AROHA, addresses: ["aroha@fernbank.example"] }] },
  { contacts: [{ ...AROHA, labels: [{}] }] },
  { contacts: [{ ...AROHA, name: 1 }] },
])("contacts that aren't as core's document says are an error", async (given) => {
  await expect(core(() => Response.json(given)).opened.contacts("home")).rejects.toThrow("core");
});
