import { expect, test, vi } from "vitest";
import { NoAccount, NotThere, openCore } from "./core";
import { account, API, message, thread } from "./fakes";

const refuse = () => new Response(null, { status: 401 });
const accounts = [account({ threads: [thread(), thread({ people: [], preview: "" })] })];
const answer = () => Response.json({ accounts });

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

test("core gives the accounts and their inboxes", async () => {
  const { get, ask } = core(answer);
  expect(await ask()).toEqual(accounts);
  expect(get.mock.calls[0]?.[0]).toBe(`${API}/v1/startup`);
  expect(sent(get.mock.calls[0])).toBe("Bearer one");
});

test("a 401 renews the token once, and tries again", async () => {
  const { get, token, ask } = core(refuse, answer);
  expect(await ask()).toEqual(accounts);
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
  ["an empty list", () => Response.json({ accounts: [] })],
])("%s says that this login has no account", async (_name, given) => {
  await expect(core(given).ask()).rejects.toBeInstanceOf(NoAccount);
});

const withThread = (changes: object) => ({
  accounts: [{ ...account(), inbox: { threads: [{ ...thread(), ...changes }], more: false } }],
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no accounts", {}],
  ["an account that is nothing", { accounts: [null] }],
  ["an account with no inbox", { accounts: [{ ...account(), inbox: undefined }] }],
  ["an account with no channel", { accounts: [{ ...account(), liveChannel: undefined }] }],
  ["an account with no totals", { accounts: [{ ...account(), totals: {} }] }],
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
