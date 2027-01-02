import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Thread } from "./core";
import { account, device, message, on, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** The keyboard shortcuts, through the real screens. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const OFF = "jmail.keysOff";

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;
let tab: Tab;

beforeEach(() => {
  world = services();
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  phone = device((...call) => world.fetch(...call), world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rect(
    this: Element,
  ) {
    return new DOMRect(0, this.matches(".past, .past *") ? -200 : 100, 10, 50);
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = () =>
  new Promise((done) => {
    setTimeout(done, 20);
  });
const after = (what: () => unknown) =>
  act(async () => {
    what();
    await settle();
  });

const T = (minute: number, changes: Partial<Thread> = {}) =>
  thread({
    id: `t${minute}`,
    subject: `T${minute}`,
    lastAt: new Date(Date.parse("2026-12-30T00:00:00Z") + minute * 60_000).toISOString(),
    arrived: minute,
    ...changes,
  });
const shop = (minute: number) =>
  T(minute, {
    senderKind: "organisation",
    people: [{ kind: "email", value: "orders@books.example", name: "Books" }],
  });

function coreHas(sweep: Thread[], id = "home"): void {
  world.accounts.push(account({ id, name: id, threads: sweep }));
  world.labels.set(id, [{ id: "lb_house", name: "House" }]);
  for (const one of sweep) {
    world.reads.set(one.id, {
      thread: one,
      messages: [message({ id: `${one.id}b` }), message({ id: `${one.id}a` })],
      more: false,
    });
  }
}
async function start(path = "/", change: (one: Tab) => void = () => undefined): Promise<void> {
  cleanup();
  tab = phone.openTab(ORIGIN + path);
  change(tab);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}
async function open(sweep: Thread[], path = "/"): Promise<void> {
  world.accounts = [];
  coreHas(sweep);
  await start(path);
}

/** Presses keys one after the other, as a keyboard does: on what has the focus. */
const keys = async (...all: (string | KeyboardEventInit)[]) => {
  for (const one of all) {
    const init = typeof one === "string" ? { key: one } : one;
    const target = document.activeElement ?? document.body;
    await after(() => fireEvent.keyDown(target, { code: `Code${init.key}`, ...init }));
  }
};
const at = () => document.activeElement?.closest<HTMLElement>(".row")?.dataset["path"];
const subjects = () =>
  [...document.querySelectorAll("main .row")].map(
    (row) => row.querySelector(".subject")?.textContent,
  );
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const where = () => tab.location.pathname;
const bar = () => screen.queryByRole("region", { name: "Chosen threads" });
const list = () => screen.queryByRole("dialog", { name: "Keyboard shortcuts" });
/** Which message has the focus, from the top. */
const nth = () =>
  [...document.querySelectorAll(".message")].findIndex((one) =>
    one.contains(document.activeElement),
  );
const control = () => screen.getByRole("switch", { name: "Keyboard shortcuts" });
const item = () => screen.getByRole("button", { name: "Keyboard shortcuts" });
/** What a browser does that keeps nothing. */
function fail(key: string): void {
  if (key === OFF) {
    throw new Error("storage is off");
  }
}
const moved = () => world.changes.map(({ id, place }) => `${id} ${place}`);

test("J and K go through the cards, and stop at each end", async () => {
  await open([T(3), T(2), T(1)]);
  await keys("j");
  expect(at()).toBe("/threads/home/t3");
  await keys("j", "j", "j");
  expect(at()).toBe("/threads/home/t1");
  await keys("k");
  expect(at()).toBe("/threads/home/t2");
  // They go on while they are held, and Caps Lock doesn't matter.
  await keys({ key: "K", repeat: true });
  expect(at()).toBe("/threads/home/t3");
});

test("J begins with the first card in sight", async () => {
  await open([T(3), T(2), T(1)]);
  document.querySelector(".row")?.classList.add("past");
  await keys("j");
  expect(at()).toBe("/threads/home/t2");
});

test("J goes into an unfolded card too", async () => {
  await open([shop(4), T(3), shop(2)]);
  await keys("j", "j");
  expect(at()).toBe("/threads/home/t3");
  await keys("k");
  await after(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.click();
    }
  });
  await keys("j");
  expect(at()).toBe("/threads/home/t4");
  await keys("j", "j");
  expect(at()).toBe("/threads/home/t3");
});

test.each([
  ["1", "now"],
  ["2", "listen"],
  ["3", "desk"],
  ["4", "think"],
  ["a", "archive"],
  ["#", "trash"],
  ["!", "spam"],
])("%s moves the card with the focus to %s, and Z undoes it", async (key, place) => {
  await open([T(3), T(2), T(1)]);
  await keys("j", "j", { key, shiftKey: /[#!]/.test(key) });
  expect(moved()).toEqual([`t2 ${place}`]);
  expect(subjects()).toEqual(["T3", "T1"]);
  expect(at()).toBe("/threads/home/t1");
  await keys("z");
  expect(subjects()).toEqual(["T3", "T2", "T1"]);
  expect(at()).toBe("/threads/home/t2");
});

test("5 asks for the day", async () => {
  await open([T(1)]);
  await keys("j", "5");
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(moved()).toEqual([]);
});

test("with no card in hand, and where the thread is already, nothing moves", async () => {
  await open([T(1)]);
  await keys("a", "1", "f", "u", "l", "x", "z");
  expect(world.changes).toEqual([]);
  expect(screen.queryByRole("dialog")).toBeNull();
  await open([T(1, { place: "now" })], "/now");
  await keys("j", "1");
  expect(world.changes).toEqual([]);
});

test("a folded card moves with all its threads", async () => {
  await open([shop(4), T(3), shop(2)]);
  await keys("j", "a");
  expect(moved()).toEqual(["t4 archive", "t2 archive"]);
});

test("F, U and L are for the card with the focus", async () => {
  await open([T(2), T(1)]);
  await keys("j", "f");
  expect(line()).toBe("Flagged: T2");
  await keys("f");
  expect(line()).toBe("Took the flag off: T2");
  await keys("u");
  expect(line()).toBe("Marked as unseen: T2");
  expect(at()).toBe("/threads/home/t2");
  await keys("l");
  expect(within(screen.getByRole("dialog")).getByRole("checkbox", { name: "House" })).toBeTruthy();
});

test("a card that a key takes off the list leaves the focus on the next", async () => {
  await open([T(2, { ...on("flagged") }), T(1, { ...on("flagged") })], "/everything/flagged");
  await keys("j", "f");
  expect(subjects()).toEqual(["T1"]);
  expect(at()).toBe("/threads/home/t1");
});

test("X chooses, and then the keys are for all that are chosen", async () => {
  await open([T(3), T(2), T(1)]);
  await keys("j", "x");
  expect(bar()?.textContent).toContain("1 chosen");
  expect(at()).toBe("/threads/home/t3");
  await keys("j", "x", "j", "a");
  expect(moved()).toEqual(["t3 archive", "t2 archive"]);
  expect(bar()).toBeNull();
  await keys("x", "Escape");
  expect(bar()).toBeNull();
  expect(subjects()).toEqual(["T1"]);
});

test("E goes to the button first, and archives with the second press", async () => {
  await open([T(2), T(1)]);
  await keys("j", "e");
  expect(document.activeElement?.textContent).toBe("Archive these 2");
  await keys({ key: "e", repeat: true });
  expect(moved()).toEqual([]);
  await keys("e");
  expect(moved()).toEqual(["t2 archive", "t1 archive"]);
  await keys("z");
  expect(subjects()).toEqual(["T2", "T1"]);
});

test("E doesn't archive the next batch right after the first", async () => {
  await open(Array.from({ length: 30 }, (_, made) => T(30 - made)));
  await keys("e", "e");
  const sent = moved().length;
  expect(sent).toBeGreaterThan(0);
  await keys("e");
  expect(moved()).toHaveLength(sent);
});

test("with two accounts, E is for the one that the user is at", async () => {
  world.accounts = [];
  coreHas([T(2)]);
  coreHas([T(1)], "work");
  await start();
  await keys("j", "j", "e", "e");
  expect(moved()).toEqual(["t1 archive"]);
});

test.each([
  ["s", "/"],
  ["n", "/now"],
  ["w", "/waiting/listen"],
  ["e", "/everything"],
  ["2", "/waiting/listen"],
  ["3", "/waiting/desk"],
  ["4", "/waiting/think"],
  ["5", "/waiting/later"],
])("G and then %s goes to %s, and moves nothing", async (key, path) => {
  await open([T(1)], path === "/" ? "/now" : "/");
  await keys("j", "g", key);
  expect(where()).toBe(path);
  expect(world.changes).toEqual([]);
});

test("after G, a key that leads nowhere does what it does alone, and so does the next", async () => {
  await open([T(2), T(1)]);
  await keys("j", "g", "a");
  expect(moved()).toEqual(["t2 archive"]);
  await keys("g", "s", "1");
  expect(where()).toBe("/");
  await keys("j", "1");
  expect(moved()).toEqual(["t2 archive", "t1 now"]);
});

test("in an open thread, J and K go through its messages, and Escape goes back", async () => {
  await open([T(2), T(1)]);
  await keys("j");
  await after(() => fireEvent.click(document.activeElement ?? document.body));
  expect(where()).toBe("/threads/home/t2");
  await keys("j", "j");
  expect(nth()).toBe(1);
  await keys("k");
  expect(nth()).toBe(0);
  await keys("Escape");
  expect(where()).toBe("/");
  expect(at()).toBe("/threads/home/t2");
});

test.each([
  ["a", "t2 archive"],
  ["#", "t2 trash"],
])("in an open thread, %s moves it", async (key, sent) => {
  await open([T(2), T(1)], "/threads/home/t2");
  await keys(key);
  expect(moved().filter((one) => !one.endsWith("undefined"))).toEqual([sent]);
  expect(where()).toBe("/");
});

test("in an open thread, F, L and U are its own controls", async () => {
  await open([T(2)], "/threads/home/t2");
  await keys("f");
  expect(screen.getByRole("button", { name: "Flagged" }).getAttribute("aria-pressed")).toBe("true");
  await keys("l");
  expect(screen.getByRole("dialog")).toBeTruthy();
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Close" })));
  await keys("u");
  expect(where()).toBe("/");
  expect(document.querySelector(".thread.unseen")).toBeTruthy();
});

test("Escape closes the menu before it leaves a thread", async () => {
  await open([T(2)], "/threads/home/t2");
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Menu" })));
  await keys("Escape");
  expect(document.querySelector(".menu")).toBeNull();
  expect(where()).toBe("/threads/home/t2");
});

test("/ goes to the search box, where the keys only type", async () => {
  await open([T(1)]);
  await keys("/");
  expect(where()).toBe("/everything");
  expect(document.activeElement).toBe(screen.getByRole("searchbox"));
  await keys("a", "?", "g", "s");
  expect(where()).toBe("/everything");
  expect(world.changes).toEqual([]);
  expect(list()).toBeNull();
});

test("Escape leaves the search box with what is in it, and the keys work again", async () => {
  await open([T(1)]);
  await keys("/");
  const box = screen.getByRole<HTMLInputElement>("searchbox");
  await after(() => fireEvent.change(box, { target: { value: "boat" } }));
  await keys("Escape");
  expect(document.activeElement).not.toBe(box);
  expect(box.value).toBe("boat");
  await keys("g", "s");
  expect(where()).toBe("/");
});

test.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }])(
  "a key does nothing together with %o",
  async (held) => {
    await open([T(1)]);
    await keys("j", { key: "a", ...held });
    expect(world.changes).toEqual([]);
  },
);

test("on the other pages only those that lead somewhere work", async () => {
  await open([T(1)], "/rules");
  await keys("j", "a", "x", "e", "Escape");
  expect(where()).toBe("/rules");
  await keys({ key: "?", shiftKey: true });
  expect(list()).toBeTruthy();
});

test("the list has a switch that turns them all off, which this browser remembers", async () => {
  await open([T(1)]);
  await keys({ key: "?", shiftKey: true });
  expect(control().getAttribute("aria-checked")).toBe("true");
  await keys("g", "n");
  expect(where()).toBe("/");
  await after(() => fireEvent.click(control()));
  expect(control().getAttribute("aria-checked")).toBe("false");
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Close" })));
  await keys("j", "?", "g", "n");
  expect([at(), list(), where()]).toEqual([undefined, null, "/"]);

  await start();
  await keys("j");
  expect(at()).toBeUndefined();
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Menu" })));
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Keyboard shortcuts" })));
  await after(() => fireEvent.click(control()));
  expect(tab.localStorage.getItem(OFF)).toBeNull();
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Close" })));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Menu" }));
  await keys("j");
  expect(at()).toBe("/threads/home/t1");
});

test("they are on, and can be turned off, in a browser that keeps nothing", async () => {
  world.accounts = [];
  coreHas([T(1)]);
  await start("/", (one) => {
    const { getItem, setItem } = one.localStorage;
    one.localStorage.getItem = (key) => {
      fail(key);
      return getItem(key);
    };
    one.localStorage.setItem = (key, value) => {
      fail(key);
      setItem(key, value);
    };
  });
  await keys("j");
  expect(at()).toBe("/threads/home/t1");
  await keys("?");
  await after(() => fireEvent.click(screen.getByRole("switch")));
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Close" })));
  await keys("?");
  expect(list()).toBeNull();
});

test("the menu leaves it out without a mouse, but not once they are off", async () => {
  await open([T(1)]);
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Menu" })));
  expect(item().className).toBe("keyed");
  await after(() => fireEvent.click(item()));
  await after(() => fireEvent.click(screen.getByRole("switch")));
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Close" })));
  await after(() => fireEvent.click(screen.getByRole("button", { name: "Menu" })));
  expect(item().className).toBe("");
});
