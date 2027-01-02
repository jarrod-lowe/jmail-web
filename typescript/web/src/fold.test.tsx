import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Thread } from "./core";
import { account, device, message, on, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** The threads of one sender in one card of Sweep, through the real screens. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const LIST = "/v1/accounts/home/threads";
const MODIFY = `${LIST}:modify`;

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  world = services();
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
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
const from = (name: string, value = "orders@books.example"): Partial<Thread> => ({
  senderKind: "organisation",
  people: [{ kind: "email", value, name }],
});
const shop = (minute: number, changes: Partial<Thread> = {}) =>
  T(minute, { ...from("Books"), ...changes });
const others = (newest: number) => Array.from({ length: 13 }, (_, nth) => T(newest - nth));
/** Four from a shop, with two others between them. */
const mixed = () => [shop(9), T(8), shop(7), shop(6), T(5), shop(4)];

function coreHas(sweep: Thread[], labels: { id: string; name: string }[] = []): void {
  world.accounts = [account({ id: "home", name: "Home", threads: sweep })];
  world.labels.set("home", labels);
  for (const one of sweep) {
    world.reads.set(one.id, { thread: one, messages: [message()], more: false });
  }
}
async function open(
  sweep: Thread[],
  path = "/",
  labels: { id: string; name: string }[] = [],
): Promise<void> {
  coreHas(sweep, labels);
  const phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}

const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const press = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("button", { name })));
const follow = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("link", { name })));
/** What each card that shows is of, from the top. */
const cards = () =>
  [...document.querySelectorAll("main .row")].map(
    (row) => row.querySelector(".subject")?.textContent,
  );
const fold = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>(".fold");
  if (!found) {
    throw new Error("no card has several threads");
  }
  return found;
};
/** What opens it. */
const opener = () => within(fold()).getByRole("button", { expanded: false, name: /threads/ });
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const sent = () => world.changes.map(({ id, place }) => `${id} ${place}`);
const calls = () => world.paths().filter((path) => path === MODIFY).length;
const at = () => document.activeElement?.closest<HTMLElement>(".row")?.dataset["path"];

test("the threads of one sender are one card, where the newest of them is", async () => {
  await open(mixed());
  expect(cards()).toEqual(["4 threads", "T8", "T5"]);
  const subjects = [...fold().querySelectorAll(".subjects bdi")].map((one) => one.textContent);
  expect(subjects).toEqual(["T9", "T7", "T6"]);
  expect(fold().querySelector(".subjects")?.textContent).toMatch(/and 1 more$/);
  expect(fold().querySelector("time")?.dateTime).toBe(shop(9).lastAt);
  expect(fold().querySelector(".new")).toBeNull();
  // The numbers are of threads.
  expect(button("Archive these 6")).toBeTruthy();
  expect(screen.getByRole("link", { name: /^Sweep/ }).textContent).toBe("Sweep 6 conversations");
});

test("it says what is in it: new ones, each name, flags and labels", async () => {
  const house = { id: "lb_house", name: "House" };
  await open(
    [
      shop(9, from("Books")),
      shop(8, { ...from("Sale"), seen: false, ...on("flagged") }),
      shop(7, { subject: "", ...on("lb_house") }),
    ],
    "/",
    [house],
  );
  const text = opener().textContent;
  expect(text).toMatch(/^Books, Sale/);
  expect(text).toContain("1 flagged");
  expect(text).toContain("Unseen 3 threads");
  expect(text).toContain("Unseen: T8");
  expect(text).toContain("(no subject)");
  expect(text).not.toContain("more");
  expect(text).toContain("House");
});

test("only Sweep folds", async () => {
  await open(mixed(), "/everything");
  expect(cards()).toEqual(["T9", "T8", "T7", "T6", "T5", "T4"]);
});

test("it unfolds and folds up again, with the focus where it was", async () => {
  await open(mixed());
  const own = opener();
  own.focus();
  await after(() => own.click());
  expect(cards()).toEqual(["4 threads", "T9", "T7", "T6", "T4", "T8", "T5"]);
  expect(own.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(own);
  expect(fold().querySelector(".subjects")).toBeNull();
  await after(() => own.click());
  expect(cards()).toEqual(["4 threads", "T8", "T5"]);
});

test("it is still unfolded after one of its threads, and the focus is on that thread", async () => {
  await open(mixed());
  await after(() => opener().click());
  await follow(/T7/);
  expect(document.querySelector("h1")?.textContent).toBe("T7");
  await follow("Sweep");
  expect(cards()).toHaveLength(7);
  expect(at()).toBe("/threads/home/t7");
});

test("Move on it moves them all in one request, and one Undo brings them back", async () => {
  await open(mixed());
  await press("Move all 4 from Books");
  await press("Desk");
  expect(sent()).toEqual(["t9 desk", "t7 desk", "t6 desk", "t4 desk"]);
  expect(calls()).toBe(1);
  expect(line()).toBe("Moved 4 to Desk");
  expect(cards()).toEqual(["T8", "T5"]);
  expect(at()).toBe("/threads/home/t8");
  await press("Undo");
  expect(cards()).toEqual(["4 threads", "T8", "T5"]);
  expect(at()).toBe(fold().dataset["path"]);
});

test("one with new mail stays as a card of its own, and the others move", async () => {
  await open(mixed());
  const newer = shop(7, { arrived: 30, lastAt: T(30).lastAt });
  coreHas([newer, ...mixed().filter(({ id }) => id !== "t7")]);
  await press("Move all 4 from Books");
  await press("Archive");
  expect(line()).toBe("Moved 3 to Archive. 1 stayed, as new mail came in");
  expect(cards()).toEqual(["T7", "T8", "T5"]);
});

test("Escape closes its row of places, and the focus is on its Move", async () => {
  await open(mixed());
  await after(() => opener().click());
  await press("Move all 4 from Books");
  await after(() => fireEvent.keyDown(document.body, { key: "Escape" }));
  expect(document.querySelector(".boxes")).toBeNull();
  expect(document.activeElement).toBe(button("Move all 4 from Books"));
});

test("one of them can move by itself, and the focus goes to the one after it", async () => {
  await open(mixed());
  await after(() => opener().click());
  await press("Move: T7");
  await press("Now");
  expect(sent()).toEqual(["t7 now"]);
  expect(cards()).toEqual(["3 threads", "T9", "T6", "T4", "T8", "T5"]);
  expect(at()).toBe("/threads/home/t6");
});

test("the last one left is an ordinary card, and has the focus", async () => {
  await open([T(10), shop(9), T(8), shop(7)]);
  await after(() => opener().click());
  await press("Move: T9");
  await press("Now");
  expect(cards()).toEqual(["T10", "T8", "T7"]);
  await press("Undo");
  // It is as the user left it.
  expect(cards()).toEqual(["T10", "2 threads", "T9", "T7", "T8"]);
  await press("Move: T7");
  await press("Now");
  expect(cards()).toEqual(["T10", "T9", "T8"]);
});

test("its letter chooses them all, and then none", async () => {
  await open(mixed());
  await press("Choose all 4 from Books");
  const letter = button("Choose all 4 from Books");
  expect(letter?.getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector(".chooser strong")?.textContent).toBe("4 chosen");
  expect(fold().classList.contains("chosen")).toBe(true);
  // A press on it chooses now, and doesn't unfold.
  expect(within(fold()).queryByRole("button", { name: /^(?!Choose|Move).*threads/ })).toBeNull();
  await press("Choose: T8");
  expect(document.querySelector(".chooser strong")?.textContent).toBe("5 chosen");
  await press("Choose all 4 from Books");
  expect(document.querySelector(".chooser strong")?.textContent).toBe("1 chosen");
  expect(letter?.getAttribute("aria-pressed")).toBe("false");
});

test("with some of them chosen it says so, and its letter chooses the rest", async () => {
  await open(mixed());
  await after(() => opener().click());
  await press("Choose: T7");
  const letter = button("Choose all 4 from Books");
  expect(letter?.getAttribute("aria-pressed")).toBe("mixed");
  await press("Choose all 4 from Books");
  expect(letter?.getAttribute("aria-pressed")).toBe("true");
  await press("Move");
  await press("Think");
  expect(calls()).toBe(1);
  expect(cards()).toEqual(["T8", "T5"]);
  expect(at()).toBe("/threads/home/t8");
});

test("new mail from the same sender waits, and then joins the card", async () => {
  await open(mixed());
  coreHas([shop(20), ...mixed()]);
  await press("Refresh");
  expect(cards()).toEqual(["4 threads", "T8", "T5"]);
  await press("Show 1 new");
  expect(cards()).toEqual(["5 threads", "T8", "T5"]);
  expect(at()).toBe(fold().dataset["path"]);
});

test("the next batch begins with its cards folded", async () => {
  // 13 cards and then 13 more, each half with two from the shop.
  await open([shop(60), shop(59), ...others(50), ...others(30)]);
  await after(() => opener().click());
  coreHas([shop(62), shop(61), shop(60), shop(59), ...others(50), ...others(30)]);
  await press("Refresh");
  await press(/^Archive these/);
  expect(cards()[0]).toBe("2 threads");
  expect(opener()).toBeTruthy();
});
