import { expect, test, vi } from "vitest";
import { NoAccount, startup } from "./core";
import { account, API, thread } from "./fakes";

const refuse = () => new Response(null, { status: 401 });
const accounts = [account({ threads: [thread(), thread({ people: [], preview: "" })] })];
const answer = () => Response.json({ accounts });

/** Core gives these answers, one after the other. */
function core(...answers: (() => Response)[]) {
  const get = vi.fn<typeof fetch>(async () => answers.shift()?.() ?? Response.error());
  const token = vi.fn<(refused?: string) => Promise<string>>(async (refused) =>
    refused === undefined ? "one" : "two",
  );
  return { get, token, ask: () => startup(API, token, get) };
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
