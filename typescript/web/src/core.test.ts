import { expect, test, vi } from "vitest";
import { NoAccount, NotThere, openCore } from "./core";
import { account, API, message, places, thread } from "./fakes";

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
  expect(await ask()).toEqual({ accounts, places });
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
  ["an account that is nothing", { places, accounts: [null] }],
  ["an account with no inbox", { places, accounts: [{ ...account(), inbox: undefined }] }],
  ["an account with no channel", { places, accounts: [{ ...account(), liveChannel: undefined }] }],
  ["an account with no totals", { places, accounts: [{ ...account(), totals: {} }] }],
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
  [
    "a file whose name is no text",
    withMessage({ files: [{ role: "raw", mediaType: "a/b", name: 1 }] }),
  ],
])("a thread with %s is an error", async (_name, given) => {
  await expect(askThread(given)).rejects.toThrow("core");
});

test("a body with no text is an error", async () => {
  const { opened } = core(() => Response.json({ html: "<p>Hi</p>" }));
  await expect(opened.body("home", message())).rejects.toThrow("core");
});

const answered = (changes: object = {}) => ({
  threads: [{ id: "abc", thread: thread({ id: "abc" }), ...changes }],
});
const change = { id: "abc", read: true, seen: "2026-12-30T00:15:00.123Z" };
const modified = (given: unknown) => () => Response.json(given);
const keys = (get: ReturnType<typeof core>["get"]) =>
  get.mock.calls.map(([, init]) => new Headers(init?.headers).get("idempotency-key"));

test("a change goes to core with a key of its own, and gives the thread as it is now", async () => {
  const given = answered();
  const { get, opened } = core(modified(given), modified(given));
  expect(await opened.modify("home", change)).toEqual(given.threads[0]);
  const [address, init] = get.mock.calls[0] ?? [];
  expect(address).toBe(`${API}/v1/accounts/home/threads:modify`);
  expect(init?.method).toBe("POST");
  expect(init?.body).toBe(JSON.stringify({ threads: [change] }));
  expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  await opened.modify("home", change);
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
  expect((await opened.modify("home", change)).id).toBe("abc");
  expect(get).toHaveBeenCalledTimes(times);
  expect(new Set(keys(get)).size).toBe(1);
});

test("a change that gets no answer twice is an error", async () => {
  const { get, opened } = core(lost, failing, modified(answered()));
  await expect(opened.modify("home", change)).rejects.toThrow("503");
  expect(get).toHaveBeenCalledTimes(2);
});

test.each([400, 404, 409, 429])(
  "a change that core refuses with a %i isn't sent again",
  async (status) => {
    const { get, opened } = core(() => new Response(null, { status }));
    await expect(opened.modify("home", change)).rejects.toThrow(String(status));
    expect(get).toHaveBeenCalledTimes(1);
  },
);

test("a 400 for a change is a fault of the app, and doesn't say that something isn't there", async () => {
  const { opened } = core(() => new Response(null, { status: 400 }));
  await expect(opened.modify("home", change)).rejects.not.toBeInstanceOf(NotThere);
});

test("a 403 for a change says that this login has no account", async () => {
  const { opened } = core(() => new Response(null, { status: 403 }));
  await expect(opened.modify("home", change)).rejects.toBeInstanceOf(NoAccount);
});

test("a login that has ended isn't tried again", async () => {
  const token = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("ended"));
  await expect(openCore(API, token, vi.fn<typeof fetch>()).modify("home", change)).rejects.toThrow(
    "ended",
  );
  expect(token).toHaveBeenCalledTimes(1);
});

test("a move goes to core as it is, and core can refuse it with the thread as it is now", async () => {
  const given = answered({ problem: "conflict" });
  const { get, opened } = core(modified(given));
  const move = { id: "abc", place: "desk", seen: "2026-12-30T00:15:00.123Z" };
  expect(await opened.modify("home", move)).toEqual(given.threads[0]);
  expect(get.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ threads: [move] }));
});

test("core can say why a thread didn't change", async () => {
  const gone = { id: "abc", problem: "notFound" };
  const { opened } = core(modified({ threads: [gone] }));
  expect(await opened.modify("home", change)).toEqual(gone);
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
  await expect(core(modified(given)).opened.modify("home", change)).rejects.toThrow("core");
});
