import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { App } from "./app";
import type { Rule } from "./core";
import {
  account,
  copyOf,
  device,
  ORIGIN,
  rule,
  SAVED,
  services,
  startingRule,
  type Tab,
  thread,
} from "./fakes";
import { createSession } from "./session";

/** The dot that says that there are starting rules to look at. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const DEFAULTS = "/v1/default-rules";
const NOTED = "jmail.startingRules";
const join = startingRule("join");
const answers = startingRule("answers");

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;
let tab: Tab;

beforeEach(() => {
  world = services();
  world.accounts = [
    account({ id: "home", name: "Home", threads: [thread({ id: "kiaora", subject: "Kia ora" })] }),
  ];
  world.starting = [join, answers];
  has([copyOf(join), copyOf(answers)]);
  phone = device((...call) => world.fetch(...call), world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
});
afterEach(cleanup);

function has(rules: Rule[], at = "home"): void {
  world.rules.set(at, { lists: [{ when: "message.arrives", rules }], afterEverything: [] });
}
/** What a browser does that keeps nothing. */
function fails(key: string): void {
  if (key === NOTED) {
    throw new Error("storage is off");
  }
}
const settle = () =>
  new Promise((done) => {
    setTimeout(done, 20);
  });
const after = (what: () => unknown) =>
  act(async () => {
    what();
    await settle();
  });
async function open(path = "/", change: (one: Tab) => void = () => undefined): Promise<void> {
  cleanup();
  tab = phone.openTab(ORIGIN + path);
  change(tab);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}
const press = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("button", { name })));
const menu = () => screen.getByRole("button", { name: /^Menu/ });
const hasDot = () => menu().querySelector(".dot") !== null;
const asked = (path: string) => world.paths().filter((one) => one === path).length;
const noted = () => tab.localStorage.getItem(NOTED);
function cutOff(path: string): () => void {
  const reach = world.fetch;
  world.fetch = async (input, init) => {
    if (new URL(input instanceof Request ? input.url : input, ORIGIN).pathname === path) {
      throw new TypeError("no network");
    }
    return reach(input, init);
  };
  return () => {
    world.fetch = reach;
  };
}

test.each<[string, () => void]>([
  ["a starting rule is missing", () => has([copyOf(join), rule("answers")])],
  [
    "a starting rule has changed",
    () => {
      world.starting = [join, startingRule("answers", { steps: [{ stop: true }] }, 2)];
    },
  ],
  [
    "only another account lacks one",
    () => {
      world.accounts.push(account({ id: "work", name: "Work" }));
      has([copyOf(join)], "work");
    },
  ],
])("a dot shows if %s, until the rules have been opened", async (_what, change) => {
  change();
  await open();
  expect(hasDot()).toBe(true);
  expect(menu().getAttribute("aria-label")).toBe("Menu with starting rules to look at");
  expect(noted()).toBeNull();
  await press(/^Menu/);
  const link = screen.getByRole("link", { name: "Rules with starting rules to look at" });
  expect(link.querySelector(".dot")).toBeTruthy();
  await after(() => fireEvent.click(link));
  expect(hasDot()).toBe(false);
  expect(menu().getAttribute("aria-label")).toBe("Menu");
  expect(noted()).toBe("a1");
  const before = asked(DEFAULTS);
  await open();
  expect(hasDot()).toBe(false);
  expect(asked(DEFAULTS)).toBe(before);
});

test("with nothing to look at there is no dot, and core isn't asked again", async () => {
  await open();
  expect([hasDot(), noted(), asked(DEFAULTS)]).toEqual([false, "a1", 1]);
  await open();
  await press("Refresh");
  expect(asked(DEFAULTS)).toBe(1);
});

test("steps that the user keeps are nothing to look at", async () => {
  has([
    copyOf(join),
    copyOf(answers, {
      steps: [{ stop: true }],
      from: { id: "answers", rev: 1, edited: true },
    }),
  ]);
  await open();
  expect([hasDot(), noted()]).toEqual([false, "a1"]);
});

test("a refresh finds another version, and then asks no more while the dot shows", async () => {
  await open();
  world.starting.push(startingRule("back"));
  world.startingVersion = "a2";
  await press("Refresh");
  expect(hasDot()).toBe(true);
  await press("Refresh");
  expect([hasDot(), asked(DEFAULTS)]).toEqual([true, 2]);
});

test("another version that comes while the rules show is seen there", async () => {
  await open("/rules");
  world.starting.push(startingRule("back"));
  world.startingVersion = "a2";
  await press("Refresh");
  expect(screen.getByRole("button", { name: /^Starting rules you don’t have/ })).toBeTruthy();
  expect([hasDot(), noted()]).toEqual([false, "a2"]);
});

test.each([DEFAULTS, "/v1/accounts/home/rules"])(
  "if %s can't be had, the mail shows all the same, and the dot comes later",
  async (path) => {
    has([copyOf(join)]);
    const reach = cutOff(path);
    await open();
    expect(screen.getByRole("link", { name: /Kia ora/ })).toBeTruthy();
    expect(screen.queryAllByRole("alert").filter((one) => one.textContent)).toEqual([]);
    expect([hasDot(), noted()]).toEqual([false, null]);
    reach();
    await press("Refresh");
    expect(hasDot()).toBe(true);
  },
);

test.each([DEFAULTS, "/v1/accounts/home/rules"])(
  "the dot stays if the page of the rules can't get %s",
  async (path) => {
    has([copyOf(join)]);
    await open();
    cutOff(path);
    await press(/^Menu/);
    await after(() => fireEvent.click(screen.getByRole("link", { name: /^Rules/ })));
    expect([hasDot(), noted()]).toEqual([true, null]);
  },
);

test("the mail doesn't wait for the rules", async () => {
  const reach = world.fetch;
  world.fetch = (input, init) =>
    new URL(input instanceof Request ? input.url : input, ORIGIN).pathname === DEFAULTS
      ? new Promise(() => undefined)
      : reach(input, init);
  await open();
  expect(screen.getByRole("link", { name: /Kia ora/ })).toBeTruthy();
  expect(hasDot()).toBe(false);
});

test("without storage the dot goes away for as long as the page is open", async () => {
  has([copyOf(join)]);
  await open("/", (one) => {
    const { localStorage: real } = one;
    one.localStorage = {
      getItem: (key) => {
        fails(key);
        return real.getItem(key);
      },
      setItem: (key, value) => {
        fails(key);
        real.setItem(key, value);
      },
      removeItem: (key) => real.removeItem(key),
    };
  });
  expect(hasDot()).toBe(true);
  await press(/^Menu/);
  await after(() => fireEvent.click(screen.getByRole("link", { name: /^Rules/ })));
  expect(hasDot()).toBe(false);
  await press("Refresh");
  expect(hasDot()).toBe(false);
});
