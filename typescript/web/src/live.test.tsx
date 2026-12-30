import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import { account, device, LIVE, places, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** Live updates, through the real screens, with a stand-in for AppSync Events. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const HOME = "/madeup-live/changes/madeup1";
const CLUB = "/madeup-live/changes/club";
const LINE = "Not updating by itself just now";
const MINUTE = 60_000;

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
  });
  world = services();
  world.live.works = true;
  phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const wait = (time: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(time);
  });
const after = (what: () => void) =>
  act(async () => {
    what();
    await vi.advanceTimersByTimeAsync(0);
  });

async function show(): Promise<Tab> {
  const tab = phone.openTab();
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(async () => {
    void session.open();
    await vi.advanceTimersByTimeAsync(0);
  });
  // Enough for what follows the start, and for the next fetch to begin at once.
  await wait(3_000);
  return tab;
}

const asked = () => world.paths().filter((path) => path === "/v1/startup").length;
const press = (name: string) =>
  after(() => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const logOut = async () => {
  await press("Menu");
  await press("Log out");
};
const says = (event: unknown = '{"threads":["kiaora"]}', channel = HOME) =>
  after(() => world.live.publish(channel, event));
const drop = () => after(() => world.live.open().at(-1)?.drop());
const newMail = (subject = "Ata mārie") => {
  world.accounts = [account({ threads: [thread({ subject })] })];
};
const leaveTab = () => vi.spyOn(page, "visibilityState", "get").mockReturnValue("hidden");
const cards = () => screen.getAllByRole("button", { name: /^Move: / }).length;
const two = () => [account(), account({ id: "club" })];
const connections = () => world.live.sockets.length;

/** An answer that the test gives when it wants to. */
function later(subject: string) {
  let give: ((answer: Response) => void) | undefined;
  const answer = new Promise<Response>((resolve) => {
    give = resolve;
  });
  world.next.set("/v1/startup", () => answer);
  return () =>
    after(() =>
      give?.(Response.json({ places, accounts: [account({ threads: [thread({ subject })] })] })),
    );
}

test("it connects with the token, listens to core's channel, and then fetches what it missed", async () => {
  await show();
  const [socket] = world.live.sockets;
  expect(connections()).toBe(1);
  expect(socket?.url).toBe(LIVE.url);
  const [name, header = ""] = socket?.protocols ?? [];
  expect(name).toBe("aws-appsync-event-ws");
  expect(header).toMatch(/^header-[\w-]+$/);
  const proof = { host: LIVE.host, Authorization: world.tokens.at(-2) };
  expect(socket?.token).toBe(proof.Authorization);
  expect(socket?.sent).toEqual([
    { type: "connection_init" },
    { type: "subscribe", id: "1", channel: HOME, authorization: proof },
  ]);
  expect(asked()).toBe(2);
});

test("a page that is left open asks core for nothing by itself", async () => {
  await show();
  for (let minute = 0; minute < 30; minute += 1) {
    await after(() => world.live.open()[0]?.say({ type: "ka" }));
    await wait(MINUTE);
  }
  expect(asked()).toBe(2);
  expect(connections()).toBe(1);
});

test.each<[string, unknown]>([
  ["text", '{"threads":["kiaora"]}'],
  ["a list of texts", ['{"threads":["kiaora"]}']],
  ["something that isn't as agreed", "{"],
  ["nothing", undefined],
])("a message as %s shows what is new, quietly", async (_name, event) => {
  await show();
  newMail();
  const answer = later("Ata mārie");
  await says(event);
  expect(screen.getByRole("button", { name: "Refresh" })).toBeTruthy();
  await answer();
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  expect(asked()).toBe(3);
});

test.each<[string, unknown]>([
  ["no JSON", "{"],
  ["nothing", "null"],
  ["a list", []],
  ["data for something else", { type: "data", id: "other", event: "{}" }],
  ["data with no ID", { type: "data", event: "{}" }],
  ["an unknown type", { type: "madeup", id: "1" }],
])("%s from the service does nothing", async (_name, message) => {
  await show();
  await after(() => world.live.open()[0]?.say(message));
  await wait(3_000);
  expect(asked()).toBe(2);
  expect(connections()).toBe(1);
});

test("a message that the service couldn't bring is a change too", async () => {
  await show();
  await after(() => world.live.open()[0]?.say({ type: "broadcast_error", id: "1", errors: [] }));
  expect(asked()).toBe(3);
});

test("many messages are few fetches, and the last one counts", async () => {
  await show();
  for (let time = 0; time < 10; time += 1) {
    await says();
    await wait(100);
  }
  expect(asked()).toBe(3);
  newMail();
  await wait(1_000);
  expect(asked()).toBe(4);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  await wait(MINUTE);
  expect(asked()).toBe(4);
});

test("the user's own move comes back as a message, which undoes nothing on the screen", async () => {
  const [bike, bill] = [
    thread({ id: "bike", subject: "Bike" }),
    thread({ id: "bill", subject: "Bill" }),
  ];
  world.accounts = [account({ threads: [bike, bill] })];
  await show();
  let answer: (() => void) | undefined;
  world.next.set("/v1/accounts/madeup1/threads:modify", async () => {
    await new Promise<void>((done) => {
      answer = done;
    });
    return Response.json({ threads: [{ id: "bill", thread: { ...bill, place: "desk" } }] });
  });
  await press("Move: Bill");
  await press("Desk");
  const seen: string[] = [];
  const watcher = new MutationObserver(() => seen.push(String(cards())));
  watcher.observe(document.body, { subtree: true, childList: true, attributes: true });
  // The message comes before the answer, and what is fetched for it is from before the change.
  let old: (() => void) | undefined;
  world.next.set("/v1/startup", async () => {
    await new Promise<void>((done) => {
      old = done;
    });
    return Response.json({ places, accounts: [account({ threads: [bike, bill] })] });
  });
  await says('{"threads":["bill"]}');
  expect(asked()).toBe(3);
  await after(() => answer?.());
  await after(() => old?.());
  expect(cards()).toBe(1);
  expect(seen.filter((one) => one !== "1")).toEqual([]);
  // Now core has it, and nothing more is asked for.
  world.accounts = [account({ threads: [bike] })];
  await says('{"threads":["bill"]}');
  await wait(3_000);
  expect(cards()).toBe(1);
  expect(seen.filter((one) => one !== "1")).toEqual([]);
  expect(asked()).toBe(4);
  watcher.disconnect();
});

test("a message during a fetch makes one more after it", async () => {
  await show();
  const answer = later("Too old");
  await says();
  await wait(5_000);
  await says();
  await says();
  expect(asked()).toBe(3);
  newMail();
  await answer();
  expect(asked()).toBe(4);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
});

test("a message during a refresh by the button makes one more after it", async () => {
  await show();
  const answer = later("Too old");
  await press("Refresh");
  await wait(5_000);
  await says();
  expect(asked()).toBe(3);
  newMail();
  await answer();
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  expect(asked()).toBe(4);
});

test("a tab that nobody can see stays connected, and fetches once when the user comes back", async () => {
  const tab = await show();
  const away = leaveTab();
  await says();
  await says();
  await wait(MINUTE);
  expect(asked()).toBe(2);
  expect(world.live.open()).toHaveLength(1);
  away.mockRestore();
  newMail();
  await after(() => {
    tab.comeBack();
    tab.focus();
  });
  await wait(MINUTE);
  expect(asked()).toBe(3);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
});

test("a connection that breaks comes back with a new token, and fetches what was missed", async () => {
  world.lifetime = 0;
  await show();
  const before = asked();
  await drop();
  newMail();
  await wait(5_000);
  const [first, second] = world.live.sockets;
  expect(connections()).toBe(2);
  expect(second?.token).not.toBe(first?.token);
  expect(second?.sent.map(({ type }) => type)).toEqual(["connection_init", "subscribe"]);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  expect(asked()).toBe(before + 1);
});

test("while the service is away the tries get rarer, but never stop", async () => {
  await show();
  world.live.works = false;
  await drop();
  for (let minute = 0; minute < 10; minute += 1) {
    for (const socket of world.live.sockets) {
      if (socket.readyState === WebSocket.CONNECTING) {
        await after(() => socket.drop());
      }
    }
    await wait(MINUTE);
  }
  expect(connections()).toBeGreaterThan(8);
  expect(connections()).toBeLessThan(20);
  world.live.works = true;
  await wait(2 * MINUTE);
  expect(world.live.open()).toHaveLength(1);
});

test("a try with no answer ends, and so does a connection that the service never takes", async () => {
  world.live.works = false;
  await show();
  await wait(20_000);
  expect(connections()).toBe(2);
  const [first, second] = world.live.sockets;
  expect(first?.readyState).toBe(WebSocket.CLOSED);
  if (second) {
    second.answer = () => undefined;
  }
  await after(() => second?.open());
  await wait(16_000);
  expect(second?.readyState).toBe(WebSocket.CLOSED);
  expect(connections()).toBe(3);
});

test("a token that can't be had now doesn't end the tries", async () => {
  world.lifetime = 0;
  await show();
  await drop();
  for (let time = 0; time < 3; time += 1) {
    world.next.set("/oauth2/token", () => {
      throw new TypeError("no network");
    });
    await wait(1_000);
  }
  world.next.clear();
  await wait(MINUTE);
  expect(world.live.open()).toHaveLength(1);
});

test("a token that the service doesn't take is renewed, but not at each failure", async () => {
  world.live.works = false;
  await show();
  const tokens = new Set<unknown>();
  const fail = async () => {
    const last = world.live.sockets.at(-1);
    if (last?.readyState === WebSocket.CONNECTING) {
      tokens.add(last.token);
      await after(() => last.drop());
    }
  };
  await fail();
  await wait(5_000);
  await fail();
  expect(tokens.size).toBe(2);
  for (let time = 0; time < 40; time += 1) {
    await wait(5_000);
    await fail();
  }
  expect(tokens.size).toBe(2);
  for (let time = 0; time < 40; time += 1) {
    await wait(5_000);
    await fail();
  }
  expect(tokens.size).toBe(3);
});

test("a connection that breaks after the service took it doesn't renew the login", async () => {
  await show();
  await drop();
  await wait(5_000);
  const [first, second] = world.live.sockets;
  expect(second?.token).toBe(first?.token);
});

test("a connection that says nothing for too long is replaced", async () => {
  await show();
  await wait(4 * MINUTE);
  await after(() => world.live.open()[0]?.say({ type: "ka" }));
  await wait(4 * MINUTE);
  expect(connections()).toBe(1);
  await wait(2 * MINUTE);
  expect(connections()).toBe(2);
  expect(world.live.open()).toHaveLength(1);
  expect(asked()).toBe(3);
});

test("the network or the user coming back connects at once", async () => {
  const tab = await show();
  world.live.works = false;
  await drop();
  await wait(5_000);
  await after(() => world.live.sockets.at(-1)?.drop());
  world.live.works = true;
  const before = connections();
  await after(tab.focus);
  expect(connections()).toBe(before + 1);
  expect(world.live.open()).toHaveLength(1);
  // This one may be dead without a word.
  await after(tab.online);
  expect(connections()).toBe(before + 2);
  expect(world.live.open()).toHaveLength(1);
});

test("a connection that died while the computer slept is replaced when the user comes back", async () => {
  const tab = await show();
  vi.setSystemTime(Date.now() + 10 * MINUTE);
  await after(tab.focus);
  expect(connections()).toBe(2);
});

test("a minute with no connection says so, until it is back", async () => {
  await show();
  world.live.works = false;
  await drop();
  await wait(MINUTE - 1_000);
  expect(screen.queryByText(LINE)).toBeNull();
  await wait(1_000);
  expect(screen.getByText(LINE)).toBeTruthy();
  world.live.works = true;
  await wait(2 * MINUTE);
  expect(screen.queryByText(LINE)).toBeNull();
});

test("the minute doesn't count while nobody can see the page", async () => {
  const tab = await show();
  world.live.works = false;
  const away = leaveTab();
  await drop();
  await wait(5 * MINUTE);
  away.mockRestore();
  await after(tab.comeBack);
  expect(screen.queryByText(LINE)).toBeNull();
  await wait(MINUTE);
  expect(screen.getByText(LINE)).toBeTruthy();
});

test("a channel that is refused is asked for again, and the others still count", async () => {
  world.accounts = two();
  world.live.refused.add(CLUB);
  await show();
  expect(asked()).toBe(2);
  await says("{}", HOME);
  expect(asked()).toBe(3);
  await wait(MINUTE);
  expect(screen.getByText(LINE)).toBeTruthy();
  world.live.refused.clear();
  await wait(MINUTE);
  expect(screen.queryByText(LINE)).toBeNull();
  expect(asked()).toBe(4);
  expect(connections()).toBe(1);
});

test("other accounts are other channels, on the same connection", async () => {
  await show();
  world.accounts = two();
  await press("Refresh");
  await wait(3_000);
  expect([...world.live.channels().values()]).toEqual([HOME, CLUB]);
  // Once more, as something may have come before it listened.
  expect(asked()).toBe(4);
  world.accounts = [account({ id: "club" })];
  await says("{}", CLUB);
  await wait(3_000);
  expect([...world.live.channels().values()]).toEqual([CLUB]);
  expect(asked()).toBe(5);
  expect(connections()).toBe(1);
});

test("a fetch that gave way to the button doesn't let another begin beside it", async () => {
  await show();
  const slow = later("Too old");
  await says();
  const answer = later("Ata mārie");
  await press("Refresh");
  await wait(3_000);
  await slow();
  await says();
  await wait(3_000);
  expect(asked()).toBe(4);
  await answer();
  expect(asked()).toBe(5);
});

test("a fetch from before a logout holds up nothing for the next login", async () => {
  await show();
  later("Too old");
  await says();
  await logOut();
  await after(() => phone.openTab().localStorage.setItem(SAVED, world.give()));
  const before = asked();
  await wait(3_000);
  expect(asked()).toBe(before + 1);
});

test("logging out closes the connection at once, before Cognito answers", async () => {
  await show();
  world.next.set("/oauth2/revoke", () => new Promise<Response>(() => undefined));
  await logOut();
  expect(world.live.open()).toEqual([]);
  await wait(5 * MINUTE);
  expect(connections()).toBe(1);
});

test("a logout in another tab closes it, and a login there opens another", async () => {
  await show();
  const other = phone.openTab().localStorage;
  await after(() => other.removeItem(SAVED));
  expect(world.live.open()).toEqual([]);
  await after(() => other.setItem(SAVED, world.give()));
  await wait(3_000);
  expect(world.live.open()).toHaveLength(1);
  expect(connections()).toBe(2);
});

test("a logout while it waits to connect again ends that too", async () => {
  await show();
  await drop();
  await logOut();
  await wait(5 * MINUTE);
  expect(connections()).toBe(1);
});

test("a login that has ended is found when it connects again, and the mail goes", async () => {
  world.lifetime = 0;
  await show();
  world.next.set("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  await drop();
  await wait(5 * MINUTE);
  expect(screen.getByRole("alert").textContent).toBe("Your login has ended. Log in again.");
  expect(screen.queryByText("Kia ora")).toBeNull();
  expect(connections()).toBe(1);
});

test("a new channel can find that the login has ended", async () => {
  world.lifetime = 0;
  await show();
  world.next.set("/v1/startup", () => {
    // The next token is the one to listen with.
    world.next.set("/oauth2/token", () =>
      Response.json({ error: "invalid_grant" }, { status: 400 }),
    );
    return Response.json({ places, accounts: two() });
  });
  await press("Refresh");
  expect(asked()).toBe(3);
  expect(screen.getByRole("alert").textContent).toBe("Your login has ended. Log in again.");
  expect(world.live.open()).toEqual([]);
});

test("no token is in the page or the logs, whatever goes wrong", async () => {
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    vi.spyOn(console, level),
  );
  world.lifetime = 0;
  world.live.refused.add(HOME);
  await show();
  await drop();
  await wait(MINUTE);
  await logOut();
  const seen = JSON.stringify(logs.flatMap((log) => log.mock.calls)) + phone.all();
  expect(world.tokens.length).toBeGreaterThan(2);
  for (const token of world.tokens) {
    expect(seen + document.documentElement.outerHTML).not.toContain(token);
  }
});
