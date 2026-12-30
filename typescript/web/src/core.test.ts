import { expect, test, vi } from "vitest";
import { NoAccount, userName } from "./core";
import { API } from "./fakes";

const refuse = () => new Response(null, { status: 401 });
const startup = () => Response.json({ user: { id: "madeup", name: "Sam Sample" } });

/** Core gives these answers, one after the other. */
function core(...answers: (() => Response)[]) {
  const get = vi.fn<typeof fetch>(async () => answers.shift()?.() ?? Response.error());
  const token = vi.fn<(refused?: string) => Promise<string>>(async (refused) =>
    refused === undefined ? "one" : "two",
  );
  return { get, token, ask: () => userName(API, token, get) };
}

const sent = (call: Parameters<typeof fetch> | undefined) =>
  new Headers(call?.[1]?.headers).get("authorization");

test("core says who is logged in", async () => {
  const { get, ask } = core(startup);
  expect(await ask()).toBe("Sam Sample");
  expect(get.mock.calls[0]?.[0]).toBe(`${API}/v1/startup`);
  expect(sent(get.mock.calls[0])).toBe("Bearer one");
});

test("a 401 renews the token once, and tries again", async () => {
  const { get, token, ask } = core(refuse, startup);
  expect(await ask()).toBe("Sam Sample");
  expect(token.mock.calls).toEqual([[], ["one"]]);
  expect(sent(get.mock.calls[1])).toBe("Bearer two");
});

test("a second 401 is an error, and not another try", async () => {
  const { get, ask } = core(refuse, refuse, startup);
  await expect(ask()).rejects.toThrow("401");
  expect(get).toHaveBeenCalledTimes(2);
});

test("a 403 says that this login has no account", async () => {
  const { ask } = core(() => Response.json({ error: { kind: "forbidden" } }, { status: 403 }));
  await expect(ask()).rejects.toBeInstanceOf(NoAccount);
});

test.each<[string, () => Response]>([
  ["a 500", () => new Response(null, { status: 500 })],
  ["no name", () => Response.json({ user: {} })],
  ["no user", () => Response.json(null)],
])("%s is an error", async (_name, answer) => {
  await expect(core(answer).ask()).rejects.toThrow("core");
});
