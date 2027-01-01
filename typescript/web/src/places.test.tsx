import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Thread } from "./core";
import {
  account,
  device,
  message,
  ORIGIN,
  places,
  SAVED,
  services,
  type Tab,
  thread,
} from "./fakes";
import { createSession } from "./session";

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const MODIFY = "/v1/accounts/home/threads:modify";
const LIST = "/v1/accounts/home/threads";
const at = (minute: number) => `2026-12-30T00:${String(minute).padStart(2, "0")}:00Z`;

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

/** Core has these in Sweep, the newest first, and the others elsewhere. All are of the account "home". */
async function open(sweep: Thread[], elsewhere: Thread[] = [], path = "/"): Promise<void> {
  const unread = sweep.filter((one) => one.unread).length;
  world.accounts = [account({ id: "home", name: "Home", threads: sweep, unread })];
  world.elsewhere.set("home", elsewhere);
  for (const one of [...sweep, ...elsewhere]) {
    world.reads.set(one.id, { thread: one, messages: [message()], more: false });
  }
  const phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}

const bike = (more: Partial<Thread> = {}) =>
  thread({ id: "bike", subject: "Bike", lastAt: at(9), arrived: 9, unread: true, ...more });
const bill = (more: Partial<Thread> = {}) =>
  thread({ id: "bill", subject: "Bill", lastAt: at(8), arrived: 8, unread: true, ...more });
const tent = (more: Partial<Thread> = {}) =>
  thread({ id: "tent", subject: "Tent", lastAt: at(7), arrived: 7, ...more });
const claim = (more: Partial<Thread> = {}) =>
  thread({ id: "claim", subject: "Claim", lastAt: at(5), arrived: 5, place: "desk", ...more });

const press = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("button", { name })));
/** A text is how the name begins, as the number of threads comes after it. */
const linkOf = (name: string | RegExp) =>
  screen.getByRole("link", { name: typeof name === "string" ? new RegExp(`^${name}`) : name });
const follow = (name: string | RegExp) => after(() => fireEvent.click(linkOf(name)));
async function move(subject: string, place: string): Promise<void> {
  await press(`Move: ${subject}`);
  await press(place);
}
/** Presses the link of an open thread that leaves it. */
const leave = () => after(() => fireEvent.click(document.querySelector(".back") ?? document.body));
const pass = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
const fail = () => new Response(null, { status: 500 });
const lost = () => {
  throw new TypeError("no network");
};
const isMenuOpen = () => screen.queryByRole("button", { name: "Log out" }) !== null;
const here = () => screen.getByText("Here").parentElement?.textContent;
const placeOfBill = () =>
  screen.getByRole("link", { name: /Bill/ }).querySelector(".where")?.textContent;
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const cards = () =>
  screen
    .queryAllByRole("button", { name: /^Move: / })
    .map((one) => one.getAttribute("aria-label")?.slice(6));
const count = () => screen.getByRole("link", { name: /^Sweep/ }).textContent;
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const alert = () => screen.queryByRole("alert")?.textContent;
const where = () => new URL(tab.location.href).pathname;
const focused = () => document.activeElement?.querySelector(".subject bdi")?.textContent;
const asked = (list: string) =>
  world.calls.filter(({ address }) => address.endsWith(`/threads?list=${list}`)).length;
const startups = () => world.paths().filter((path) => path === "/v1/startup").length;

/** An answer to the next call of a path, that the test gives when it wants to. */
function later(path: string, given?: unknown, status = 200) {
  let give: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(path, async () => {
    await wait;
    return Response.json(given, { status });
  });
  return () => after(() => give?.());
}
/** What core answers to a change of one thread. */
const now = (one: Thread, problem?: string) => ({
  threads: [{ id: one.id, thread: one, problem }],
});
const pageOf = (...threads: Thread[]) => ({ threads, more: false });

const tabs = () => within(screen.getByRole("navigation", { name: "Lists" })).getAllByRole("link");
const names = (links: HTMLElement[]) => links.map((one) => one.textContent);
const numbers = () => names(tabs()).slice(0, 3);
/** The numbers in the tabs that say that some are unread. */
const coloured = () => [...document.querySelectorAll(".tabs .some")].map((one) => one.textContent);

test("the tabs say how many threads they have, but for Everything", async () => {
  await open(
    [bike(), bill(), tent()],
    [claim({ unread: true }), claim({ id: "b", place: "think" }), tent({ id: "c", place: "now" })],
  );
  expect(names(tabs())).toEqual([
    "Sweep 3 conversations, 2 unread",
    "Now 1 conversation",
    "Waiting 2 conversations, 1 unread",
    "Everything",
  ]);
  expect(coloured()).toEqual(["3 conversations, 2 unread", "2 conversations, 1 unread"]);
  expect(tabs().map((one) => one.getAttribute("aria-current"))).toEqual(["page", null, null, null]);
  expect(document.body.textContent).not.toContain("Inbox");
});

test("a place with nothing in it has no number, and one with very many has a short one", async () => {
  await open([bike()]);
  expect(names(tabs()).slice(1)).toEqual(["Now", "Waiting", "Everything"]);
  world.accounts = [account({ id: "home", threads: [bike()], total: 1000, more: true })];
  await press("Refresh");
  expect(count()).toBe("Sweep 999+ conversations");
});

test("a tab counts all the accounts, and each part of it is counted by itself", async () => {
  await open([bike()], [claim()], "/waiting/desk");
  world.accounts = [...world.accounts, account({ id: "club", name: "Club", total: 4 })];
  world.elsewhere.set("club", [claim({ id: "roster" }), claim({ id: "b", place: "listen" })]);
  await press("Refresh");
  expect(names(tabs()).slice(0, 3)).toEqual([
    "Sweep 5 conversations, 1 unread",
    "Now",
    "Waiting 3 conversations",
  ]);
  const parts = () => names(within(screen.getByRole("main")).getAllByRole("link")).slice(0, 6);
  expect(parts().slice(0, 3)).toEqual(["Listen 1 conversation", "Desk 2 conversations", "Think"]);
  expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual([
    "Home 1 conversation",
    "Club 1 conversation",
  ]);
  await follow("Everything");
  expect(parts()).toEqual(["All", "Unread 1 conversation", "Flagged", "Archive", "Trash", "Spam"]);
});

test("a move and a read mark change every count at once, and core's answer leaves them right", async () => {
  await open([bike(), bill()], [claim()]);
  const answer = later(MODIFY, now(bill({ place: "desk" })));
  await move("Bill", "Desk");
  const moved = ["Sweep 1 conversation, 1 unread", "Now", "Waiting 2 conversations, 1 unread"];
  expect(numbers()).toEqual(moved);
  await answer();
  expect(numbers()).toEqual(moved);
  await follow(/Bike/);
  expect(numbers()).toEqual(["Sweep 1 conversation", "Now", "Waiting 2 conversations, 1 unread"]);
  await press("Now");
  const last = ["Sweep", "Now 1 conversation", "Waiting 2 conversations, 1 unread"];
  expect(numbers()).toEqual(last);
});

test.each([
  ["/", "Sweep", ["Bike"]],
  ["/now", "Now", []],
  ["/waiting/desk", "Desk", ["Claim"]],
  ["/everything", "Everything", ["Bike", "Claim"]],
  ["/everything/unread", "Unread", ["Bike"]],
  ["/everything/archive", "Archive", []],
])("a page that opens at %s shows %s", async (path, name, subjects) => {
  await open([bike()], [claim()], path);
  expect(title()).toBe(name);
  expect(cards()).toEqual(subjects);
  expect(where()).toBe(path);
  expect(startups()).toBe(1);
});

test("Back goes through the lists, and Waiting opens on the part that was used last", async () => {
  await open([bike()], [claim()]);
  await follow("Waiting");
  expect([title(), where()]).toEqual(["Listen", "/waiting/listen"]);
  await follow("Desk");
  await follow("Now");
  await follow("Waiting");
  expect([title(), where(), cards()]).toEqual(["Desk", "/waiting/desk", ["Claim"]]);
  await after(tab.history.back);
  expect(title()).toBe("Now");
  await after(tab.history.back);
  expect(title()).toBe("Desk");
});

test("what was used last is gone after logging out", async () => {
  await open([bike()], [claim()], "/waiting/desk");
  await press("Menu");
  await press("Log out");
  expect(where()).toBe("/");
  tab.localStorage.setItem(SAVED, world.give());
  cleanup();
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  expect(linkOf("Waiting").getAttribute("href")).toBe("/waiting/listen");
});

test("a list is got when it shows, with the one there was showing meanwhile", async () => {
  await open([bike()], [claim()]);
  expect(asked("desk")).toBe(0);
  const first = later(LIST, pageOf(claim()));
  await follow("Waiting");
  expect(screen.getByText("Loading…")).toBeTruthy();
  await first();
  expect(cards()).toEqual([]);
  await follow("Desk");
  await follow("Sweep");
  const again = later(LIST, pageOf(claim(), tent({ place: "desk" })));
  await follow("Waiting");
  expect(cards()).toEqual(["Claim"]);
  await again();
  expect(cards()).toEqual(["Tent", "Claim"]);
  expect(startups()).toBe(1);
});

test("Refresh, coming back and a message get the list that shows, and Sweep's count", async () => {
  world.live.works = true;
  await open([bike()], [claim()], "/waiting/desk");
  // Once more, as something may have come before it listened.
  expect([startups(), asked("desk")]).toEqual([2, 2]);
  await press("Refresh");
  await pass(2_000);
  await after(tab.comeBack);
  await pass(2_000);
  world.accounts = [account({ id: "home", threads: [bike(), bill()], unread: 2 })];
  await after(() => world.live.publish("/madeup-live/changes/home", "{}"));
  expect([startups(), asked("desk")]).toEqual([5, 5]);
  expect(count()).toBe("Sweep 2 conversations, 2 unread");
});

test("a list that can't be got says so, and keeps what there was", async () => {
  await open([bike()], [claim()], "/waiting/desk");
  world.next.set(LIST, fail);
  await press("Refresh");
  expect(alert()).toContain("Couldn’t refresh.");
  expect(cards()).toEqual(["Claim"]);
  await follow("Now");
  expect(alert()).toBeUndefined();
  world.next.set(LIST, fail);
  await follow("Everything");
  expect(alert()).toContain("Couldn’t get this list.");
  await press("Try again");
  expect(cards()).toEqual(["Bike", "Claim"]);
});

test("a move shows at once, says where, and leaves the count right", async () => {
  await open([bike(), bill(), tent()]);
  const answer = later(MODIFY, now(bill({ place: "desk" })));
  await move("Bill", "Desk");
  expect([cards(), count(), line(), focused()]).toEqual([
    ["Bike", "Tent"],
    "Sweep 2 conversations, 1 unread",
    "Moved to Desk: Bill",
    "Tent",
  ]);
  expect(screen.getByRole("status").textContent).toBe("Moved to Desk: Bill");
  await answer();
  expect([cards(), count(), line(), focused()]).toEqual([
    ["Bike", "Tent"],
    "Sweep 2 conversations, 1 unread",
    "Moved to Desk: Bill",
    "Tent",
  ]);
  expect(world.changes).toEqual([{ id: "bill", place: "desk", arrived: 8 }]);
});

test("a moved thread is in its list by time, before that is got again", async () => {
  await open([bike(), bill()], [claim()], "/waiting/desk");
  await follow(/^Sweep/);
  await move("Bill", "Desk");
  const answer = later(LIST, pageOf(claim(), bill({ place: "desk" })));
  await follow("Waiting");
  expect(cards()).toEqual(["Bill", "Claim"]);
  await answer();
  expect(cards()).toEqual(["Bill", "Claim"]);
});

test("moving the last card leaves an empty list, with the focus on its heading", async () => {
  await open([], [claim()], "/waiting/desk");
  await move("Claim", "Archive");
  expect(screen.getByText("There’s nothing here.")).toBeTruthy();
  expect(linkOf("Waiting").textContent).toBe("Waiting");
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
});

test("Undo is a move back, with what core last said of the thread", async () => {
  await open([bike(), bill()]);
  world.next.set(MODIFY, () => Response.json(now(bill({ place: "desk", lastAt: at(8) }))));
  await move("Bill", "Desk");
  await press("Undo");
  expect(world.changes.at(-1)).toEqual({ id: "bill", place: "inbox", arrived: 8 });
  expect(cards()).toEqual(["Bike", "Bill"]);
  expect(count()).toBe("Sweep 2 conversations, 2 unread");
  expect(line()).toBe("Moved back to Sweep: Bill");
  expect(focused()).toBe("Bill");
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

test("Undo before core has answered waits for that, and shows at once", async () => {
  await open([bike(), bill()]);
  const answer = later(MODIFY, now(bill({ place: "desk", lastAt: at(8) })));
  await move("Bill", "Desk");
  await press("Undo");
  expect(cards()).toEqual(["Bike", "Bill"]);
  expect(world.changes).toHaveLength(1);
  const undone = later(MODIFY, now(bill()));
  await answer();
  expect(world.changes.map((one) => "place" in one && one.place)).toEqual(["desk", "inbox"]);
  expect([cards(), line()]).toEqual([["Bike", "Bill"], "Moved back to Sweep: Bill"]);
  await undone();
  expect(cards()).toEqual(["Bike", "Bill"]);
});

test("Undo marks unread again what a rule of core's marked read at the move", async () => {
  world.archivedIsRead = true;
  await open([bike(), tent()]);
  await move("Bike", "Archive");
  await press("Undo");
  expect(world.changes.at(-1)).toEqual({ id: "bike", place: "inbox", read: false, arrived: 9 });
  expect(count()).toBe("Sweep 2 conversations, 1 unread");
  expect(line()).toBe("Moved back to Sweep: Bike");
  await move("Tent", "Archive");
  await press("Undo");
  expect(world.changes.at(-1)).toEqual({ id: "tent", place: "inbox", arrived: 7 });
});

test("Undo before core has said that it marked the thread read still marks it unread", async () => {
  await open([bike(), bill()]);
  const answer = later(MODIFY, now(bill({ place: "archive", unread: false })));
  await move("Bill", "Archive");
  await press("Undo");
  expect(count()).toBe("Sweep 2 conversations, 2 unread");
  const undone = later(MODIFY, now(bill()));
  await answer();
  expect(world.changes.at(-1)).toEqual({ id: "bill", place: "inbox", read: false, arrived: 8 });
  expect(count()).toBe("Sweep 2 conversations, 2 unread");
  await undone();
  expect(count()).toBe("Sweep 2 conversations, 2 unread");
});

test("Undo of a move that core refused sends nothing, and says why", async () => {
  await open([], [bill({ place: "desk" })], "/waiting/desk");
  const newer = bill({ lastAt: at(20), arrived: 20, place: "inbox" });
  const answer = later(MODIFY, now(newer, "conflict"));
  await move("Bill", "Archive");
  await press("Undo");
  coreHas([newer], []);
  await answer();
  expect(world.changes).toHaveLength(1);
  expect(alert()).toBe("Something new came in, so this wasn’t moved: Bill");
  expect(line()).toBeUndefined();
  expect(cards()).toEqual([]);
  await follow(/^Sweep/);
  expect(cards()).toEqual(["Bill"]);
});

test("a failed Undo says so in another thread that is open, until it is closed", async () => {
  await open([bill(), tent()]);
  await move("Bill", "Desk");
  await follow(/Tent/);
  world.next.set(MODIFY, () => new Response(null, { status: 409 }));
  await press("Undo");
  expect(title()).toBe("Tent");
  expect([alert(), line()]).toEqual(["Couldn’t move this: Bill", undefined]);
  await press("Close");
  expect(alert()).toBeUndefined();
  expect(document.activeElement?.textContent).toBe("Tent");
});

test.each<[string, () => Response, string]>([
  [
    "had something newer",
    () => Response.json(now(bill({ lastAt: at(20), arrived: 20, preview: "Newer" }), "conflict")),
    "Something new came in, so this wasn’t moved: Bill",
  ],
  [
    "has no such thread",
    () => Response.json({ threads: [{ id: "bill", problem: "notFound" }] }),
    "This isn’t there any more, so it wasn’t moved: Bill",
  ],
  ["refused", () => new Response(null, { status: 409 }), "Couldn’t move this: Bill"],
])("a move that core %s puts the card back, and says why", async (_name, given, why) => {
  await open([bill(), tent()]);
  world.next.set(MODIFY, given);
  await move("Bill", "Desk");
  expect([cards(), count(), alert(), line()]).toEqual([
    ["Bill", "Tent"],
    "Sweep 2 conversations, 1 unread",
    why,
    undefined,
  ]);
});

test("a move with no connection puts the card back, and says so", async () => {
  await open([bill(), tent()]);
  // It is tried twice.
  world.next.set(MODIFY, () => {
    world.next.set(MODIFY, lost);
    return lost();
  });
  await move("Bill", "Desk");
  expect(cards()).toEqual(["Bill", "Tent"]);
  expect(alert()).toBe("Couldn’t reach jmail to move this: Bill");
  await move("Bill", "Desk");
  expect(alert()).toBeUndefined();
});

test("the line says where core put it, if that isn't where it was to go", async () => {
  await open([bike(), bill()]);
  world.next.set(MODIFY, () => Response.json(now(bill({ lastAt: at(20), arrived: 20 }))));
  await move("Bill", "Archive");
  expect(line()).toBe("Still in Sweep, as something new came in: Bill");
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  expect(cards()).toEqual(["Bill", "Bike"]);
  world.next.set(MODIFY, () => Response.json(now(bike({ place: "now" }))));
  await move("Bike", "Desk");
  expect(line()).toBe("Moved to Now, as your rules say: Bike");
  world.next.set(MODIFY, () =>
    Response.json(now(bill({ lastAt: at(20), arrived: 20, place: "madeup" }))),
  );
  await move("Bill", "Desk");
  expect(line()).toBe("Moved to another place, as your rules say: Bill");
});

/** What core has from now on, as after a change that it hasn't answered yet. */
function coreHas(sweep: Thread[], elsewhere: Thread[]): void {
  const unread = sweep.filter((one) => one.unread).length;
  world.accounts = [account({ id: "home", name: "Home", threads: sweep, unread })];
  world.elsewhere.set("home", elsewhere);
}

test.each<[string, Thread[], Thread[], () => Promise<void>, Thread, string[]]>([
  [
    "a move between two other places",
    [],
    [claim(), claim({ id: "roster", subject: "Roster" })],
    () => move("Claim", "Now"),
    claim({ place: "now" }),
    ["Sweep", "Now 1 conversation", "Waiting 1 conversation"],
  ],
  [
    "a move from Sweep",
    [bike(), tent()],
    [],
    () => move("Bike", "Now"),
    bike({ place: "now" }),
    ["Sweep 1 conversation", "Now 1 conversation, 1 unread", "Waiting"],
  ],
  [
    "a read mark",
    [bike(), tent()],
    [],
    () => follow(/Bike/),
    bike({ unread: false }),
    ["Sweep 2 conversations", "Now", "Waiting"],
  ],
])(
  "%s that a refresh has already isn't counted twice",
  async (_name, sweep, elsewhere, change, done, expected) => {
    await open(sweep, elsewhere, sweep.length > 0 ? "/" : "/waiting/desk");
    const answer = later(MODIFY, now(done));
    await change();
    expect(numbers()).toEqual(expected);
    const rest = [...sweep, ...elsewhere].filter(({ id }) => id !== done.id);
    const all = [done, ...rest];
    coreHas(
      all.filter(({ place }) => place === "inbox"),
      all.filter(({ place }) => place !== "inbox"),
    );
    await press("Refresh");
    expect(numbers()).toEqual(expected);
    await pass(2_000);
    const before = startups();
    await answer();
    expect(numbers()).toEqual(expected);
    // Core is asked once more, as its answer from before can't be used.
    await pass(10_000);
    await after(() => undefined);
    expect(startups()).toBe(before + 1);
    expect(numbers()).toEqual(expected);
  },
);

test("the counts are right through quick moves, whichever of them a refresh has", async () => {
  await open([bike(), tent()]);
  await follow("Everything");
  const first = later(MODIFY, now(bike({ place: "desk" })));
  await move("Bike", "Desk");
  await move("Bike", "Now");
  const expected = ["Sweep 1 conversation", "Now 1 conversation, 1 unread", "Waiting"];
  coreHas([tent()], [bike({ place: "desk" })]);
  await press("Refresh");
  expect(numbers()).toEqual(expected);
  const second = later(MODIFY, now(bike({ place: "now" })));
  await pass(2_000);
  const before = startups();
  await first();
  expect(numbers()).toEqual(expected);
  // The other is still on its way, so it is too early to ask.
  expect(startups()).toBe(before);
  coreHas([tent()], [bike({ place: "now" })]);
  await second();
  expect(startups()).toBe(before + 1);
  expect(numbers()).toEqual(expected);
});

test("a move that core refuses leaves the counts as they were, after a refresh meanwhile too", async () => {
  await open([bike(), tent()]);
  const answer = later(MODIFY, now(bike(), "conflict"));
  await move("Bike", "Now");
  await press("Refresh");
  expect(numbers()).toEqual(["Sweep 1 conversation", "Now 1 conversation, 1 unread", "Waiting"]);
  await answer();
  expect(numbers()).toEqual(["Sweep 2 conversations, 1 unread", "Now", "Waiting"]);
});

test("a thread that is newer than the counts is counted as it was in them", async () => {
  await open([bike({ unread: false }), bill()]);
  const newer = bike({ lastAt: at(12), arrived: 12 });
  world.reads.set("bike", { thread: newer, messages: [message()], more: false });
  world.next.set(MODIFY, () => Response.json(now({ ...newer, unread: false })));
  await follow(/Bike/);
  expect(numbers()[0]).toBe("Sweep 2 conversations, 1 unread");
});

test("a thread that the counts came without has them asked for again", async () => {
  await open(
    [],
    [claim(), claim({ id: "roster", subject: "Roster", unread: true })],
    "/waiting/desk",
  );
  const newer = claim({ lastAt: at(12), arrived: 12, unread: true });
  world.reads.set("claim", { thread: newer, messages: [message()], more: false });
  world.next.set(MODIFY, () => Response.json(now({ ...newer, unread: false })));
  const before = startups();
  await follow(/Claim/);
  await pass(2_000);
  await after(() => undefined);
  expect(startups()).toBe(before + 1);
  expect(numbers()).toEqual(["Sweep", "Now", "Waiting 2 conversations, 1 unread"]);
});

test("a refresh that a move began and ended in is asked for once more", async () => {
  await open([bike(), tent()]);
  const answer = later("/v1/startup", { accounts: world.accounts, places });
  await press("Refresh");
  await move("Bike", "Now");
  const expected = ["Sweep 1 conversation", "Now 1 conversation, 1 unread", "Waiting"];
  await pass(2_000);
  const before = startups();
  await answer();
  expect(numbers()).toEqual(expected);
  expect(startups()).toBe(before + 1);
});

test("quick moves of one thread go one after the other, and the last counts", async () => {
  await open([bike(), bill()], [], "/everything");
  const first = later(MODIFY, now(bill({ place: "desk" })));
  await move("Bill", "Desk");
  expect(focused()).toBe("Bill");
  await move("Bill", "Think");
  expect(world.changes).toHaveLength(1);
  expect(placeOfBill()).toBe("In Think");
  await first();
  expect(world.changes).toHaveLength(2);
  expect([placeOfBill(), line()]).toEqual(["In Think", "Moved to Think: Bill"]);
  await press("Undo");
  expect(placeOfBill()).toBe("In Desk");
});

test("a first move that fails says nothing if another came after it", async () => {
  await open([bike(), bill()], [], "/everything");
  const first = later(MODIFY, {}, 409);
  await move("Bill", "Desk");
  await move("Bill", "Think");
  await first();
  expect(alert()).toBeUndefined();
  expect(line()).toBe("Moved to Think: Bill");
});

test.each([
  ["/v1/startup", "/", "inbox", ["Tent"]],
  [LIST, "/now", "now", []],
])(
  "an answer of %s from before a move doesn't bring the card back",
  async (path, from, place, rest) => {
    const one = bill({ place });
    const sweep = place === "inbox" ? [one, tent()] : [tent()];
    await open(sweep, place === "inbox" ? [] : [one], from);
    const stale = path === LIST ? pageOf(one) : { accounts: world.accounts, places };
    const answer = later(path, stale);
    await press("Refresh");
    await move("Bill", "Archive");
    expect(cards()).toEqual(rest);
    await answer();
    expect(cards()).toEqual(rest);
    expect(count()).toBe("Sweep 1 conversation");
  },
);

test("a list that was asked for before a move doesn't lose the thread that came to it", async () => {
  await open([bill()], [claim()], "/waiting/desk");
  await follow(/^Sweep/);
  const moved = later(MODIFY, now(bill({ place: "desk" })));
  await move("Bill", "Desk");
  const stale = later(LIST, pageOf(claim()));
  await follow("Waiting");
  await moved();
  await stale();
  expect(cards()).toEqual(["Bill", "Claim"]);
  // What is asked for after that is believed.
  world.elsewhere.set("home", [claim()]);
  await press("Refresh");
  expect(cards()).toEqual(["Claim"]);
});

test("an older answer for a list doesn't take the place of a newer one", async () => {
  await open([], [claim()], "/waiting/desk");
  const slow = later(LIST, pageOf());
  await press("Refresh");
  await follow("Now");
  await after(tab.history.back);
  expect(cards()).toEqual(["Claim"]);
  await slow();
  expect(cards()).toEqual(["Claim"]);
});

test("a move from an open thread returns to the list that it is from", async () => {
  await open([], [claim(), bill({ place: "desk", unread: false })], "/waiting/desk");
  await follow(/Bill/);
  const back = within(screen.getByRole("main")).getByRole("link", { name: "Desk" });
  expect(back.getAttribute("href")).toBe("/waiting/desk");
  expect(linkOf("Waiting").getAttribute("aria-current")).toBe("true");
  await press("Archive");
  expect([where(), cards(), line(), focused()]).toEqual([
    "/waiting/desk",
    ["Claim"],
    "Moved to Archive: Bill",
    "Claim",
  ]);
});

test("a move from an open thread goes after its mark, with only the messages that the user saw", async () => {
  await open([bill(), tent()]);
  const marked = later(MODIFY, now(bill({ unread: true, lastAt: at(20), arrived: 20 })));
  await follow(/Bill/);
  await press("Trash");
  expect(world.changes).toEqual([{ id: "bill", read: true, arrived: 8 }]);
  expect([cards(), count(), line()]).toEqual([
    ["Tent"],
    "Sweep 1 conversation",
    "Moved to Trash: Bill",
  ]);
  await marked();
  expect(world.changes.at(-1)).toEqual({ id: "bill", place: "trash", arrived: 8 });
});

test("a thread that opens at its own address goes back to Sweep after a move", async () => {
  await open([tent()], [claim()], "/threads/home/claim");
  expect(screen.getByRole("button", { name: /^Desk/ }).getAttribute("aria-disabled")).toBe("true");
  await press("Now");
  expect([where(), title(), line()]).toEqual(["/", "Sweep", "Moved to Now: Claim"]);
  await press("Undo");
  expect(world.changes.at(-1)).toEqual({ id: "claim", place: "desk", arrived: 5 });
});

test("a thread that is opened again shows the place that it was moved to", async () => {
  await open([bill({ unread: false })]);
  const slow = later(MODIFY, now(bill({ unread: false, place: "desk" })));
  await move("Bill", "Desk");
  await follow("Waiting");
  await follow("Desk");
  await follow(/Bill/);
  expect(here()).toBe("DeskHere");
  await slow();
  expect(here()).toBe("DeskHere");
});

test("the line of a thread's move stays while another is open, and Undo leaves that one open", async () => {
  await open([bike({ unread: false }), bill()]);
  await move("Bill", "Desk");
  await follow(/Bike/);
  expect(line()).toBe("Moved to Desk: Bill");
  screen.getByRole("button", { name: "Undo" }).focus();
  await press("Undo");
  expect(title()).toBe("Bike");
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
});

test("the line goes after 10 seconds, but not from under the focus or the pointer", async () => {
  await open([bike(), bill(), tent()]);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  fireEvent.click(screen.getByRole("button", { name: "Move: Bill" }));
  fireEvent.click(screen.getByRole("button", { name: "Desk" }));
  await pass(0);
  await pass(9000);
  expect(line()).toBe("Moved to Desk: Bill");
  const box = document.querySelector(".line") ?? document.body;
  fireEvent.pointerEnter(box, { pointerType: "mouse" });
  await pass(10_000);
  expect(line()).toBe("Moved to Desk: Bill");
  act(() => screen.getByRole("button", { name: "Undo" }).focus());
  fireEvent.pointerLeave(box);
  await pass(10_000);
  expect(line()).toBe("Moved to Desk: Bill");
  act(() => screen.getByRole("heading", { level: 1 }).focus());
  await pass(10_000);
  expect(line()).toBeUndefined();
  expect(screen.getByRole("status").textContent).toBe("");
});

test("a new move takes the place of the line", async () => {
  await open([bike(), bill()]);
  await move("Bill", "Desk");
  await move("Bike", "Listen");
  expect(line()).toBe("Moved to Listen: Bike");
});

test("each list is where it was after a thread", async () => {
  await open([bike()], [claim()], "/waiting/desk");
  const to = vi.fn<(left: number, top: number) => void>();
  vi.stubGlobal("scrollTo", to);
  vi.spyOn(window, "scrollY", "get").mockReturnValue(210);
  fireEvent.scroll(window);
  await follow(/Claim/);
  await leave();
  expect(to).toHaveBeenLastCalledWith(0, 210);
  await follow("Now");
  expect(to).toHaveBeenLastCalledWith(0, 0);
  vi.unstubAllGlobals();
});

test("the menu opens and closes, and has only Log out", async () => {
  await open([bike()]);
  const menu = screen.getByRole("button", { name: "Menu" });
  await press("Menu");
  expect([isMenuOpen(), menu.getAttribute("aria-expanded")]).toEqual([true, "true"]);
  screen.getByRole("button", { name: "Log out" }).focus();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect([isMenuOpen(), document.activeElement]).toEqual([false, menu]);
  await press("Menu");
  fireEvent.pointerDown(screen.getByRole("main"));
  expect(isMenuOpen()).toBe(false);
});

test("each account has its own threads in each list, and a move is of that account", async () => {
  const other = claim({ id: "roster", subject: "Roster" });
  await open([bill()], [claim()], "/waiting/desk");
  world.accounts = [...world.accounts, account({ id: "club", name: "Club" })];
  world.elsewhere.set("club", [other]);
  await press("Refresh");
  await press("Refresh");
  const club = screen.getByRole("region", { name: /^Club/ });
  expect(within(club).getByText("Roster")).toBeTruthy();
  expect(within(club).queryByText("Claim")).toBeNull();
  await move("Roster", "Now");
  expect(world.paths().at(-1)).toBe("/v1/accounts/club/threads:modify");
  expect(cards()).toEqual(["Claim"]);
});

test("Refresh in an open thread gets it again", async () => {
  await open([bill({ unread: false })]);
  await follow(/Bill/);
  world.reads.set("bill", {
    thread: bill({ unread: false, subject: "Bill, corrected" }),
    messages: [message()],
    more: false,
  });
  await press("Refresh");
  expect(title()).toBe("Bill, corrected");
});

test("nothing about where the user was, or a thread, is saved on the device", async () => {
  await open([bill()], [claim()], "/waiting/desk");
  await follow(/Claim/);
  await press("Now");
  expect(JSON.stringify(tab.history.state) + tab.sessionStorage.all()).not.toContain("Claim");
});
