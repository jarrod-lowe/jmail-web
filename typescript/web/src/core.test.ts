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
