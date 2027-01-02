import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Message, Thread } from "./core";
import { device, message, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** What comes in while a thread is open, through the real screens. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const CALL = "/v1/accounts/madeup1/threads/kiaora";
const BEFORE = "2026-12-30T00:15:00.123Z";
const LATER = "2026-12-30T01:00:00.456Z";

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;
/** What the page waits to see, and what to call then. */
let awaited: Map<Element, (part: number) => void>;
let arrivesInSight: boolean;
type Entry = Pick<IntersectionObserverEntry, "target" | "intersectionRatio">;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
  });
  world = services();
  world.live.works = true;
  phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  awaited = new Map();
  arrivesInSight = false;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly #said: (entries: Entry[]) => void;
      readonly #at = new Set<Element>();
      constructor(said: (entries: Entry[]) => void) {
        this.#said = said;
      }
      observe(target: Element) {
        this.#at.add(target);
        const say = (part: number) => this.#said([{ target, intersectionRatio: part }]);
        awaited.set(target, say);
        say(arrivesInSight ? 1 : 0);
      }
      disconnect() {
        for (const target of this.#at) {
          awaited.delete(target);
        }
      }
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
const press = (name: string | RegExp) =>
  after(() => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const says = (...threads: string[]) =>
  after(() => world.live.publish("/madeup-live/changes/madeup1", JSON.stringify({ threads })));
/** The user scrolls to what came last, until this part of its first line is in sight. */
const scrollToIt = (part = 1) =>
  after(() => {
    for (const seen of awaited.values()) {
      seen(part);
    }
  });
const asked = () => world.paths().filter((path) => path === CALL).length;
const cards = () => screen.getAllByRole("article");
const texts = () => cards().map((card) => card.querySelector(".text")?.textContent);
const here = () => screen.getByRole("button", { name: /Here/ }).textContent;
const noNetwork = () => {
  throw new TypeError("no network");
};

/** A message that says this. */
const saying = (text: string, more: Partial<Message> = {}) =>
  message({ content: { version: "1", body: { text } }, ...more });
const first = saying("The first");
const second = saying("The second");

/** What core is asked for when the newest message has been in sight. */
const inSight = () => ({
  thread: "kiaora",
  messages: [world.reads.get("kiaora")?.messages[0]?.id],
  seen: true,
});

/** What core has of the thread. The newest is first. */
function has(messages: Message[], changes: Partial<Thread> = {}, more = false): void {
  const now = thread({ id: "kiaora", subject: "Kia ora", ...changes });
  world.reads.set("kiaora", { thread: now, messages, more });
}
const comes = (text = "The third", more: Partial<Message> = {}, changes: Partial<Thread> = {}) =>
  has([saying(text, { seen: false, ...more }), second, first], {
    seen: false,
    lastAt: LATER,
    arrived: 2,
    ...changes,
  });

async function show(messages = [second, first], changes: Partial<Thread> = {}): Promise<Tab> {
  has(messages, changes);
  const tab = phone.openTab(`${ORIGIN}/threads/madeup1/kiaora`);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await after(() => void session.open());
  // Enough for what follows the start, and for the next fetch to begin at once.
  await wait(5_000);
  return tab;
}

test("a new message is added at the bottom, and nothing else changes", async () => {
  const html = { version: "1", body: { text: "Hi", html: "<p>Hi</p>" } };
  const shown = [
    message({ id: "warned", suspect: true, content: html }),
    message({ id: "closed", participants: [], content: { version: "1", body: { text: "No" } } }),
    message({ id: "opened", content: { version: "1" } }),
  ];
  world.bodies.set("opened", { text: "Opened by hand" });
  await show(shown);
  await press("Show it anyway");
  await after(() => fireEvent.click(within(cards()[0] ?? page.body).getByRole("button")));
  const toggle = screen.getByRole("button", { name: /^Unknown sender/ });
  toggle.focus();
  const before = cards();
  const looks = before.map((card) => card.outerHTML);
  const frame = screen.getByTitle("Message from Someone");
  const calls = world.paths().filter((path) => path.includes("/messages/")).length;
  const scrolls = [vi.spyOn(window, "scrollTo"), vi.spyOn(Element.prototype, "scrollIntoView")];
  const moved: Node[] = [];
  const watcher = new MutationObserver((list) => {
    moved.push(...list.flatMap(({ removedNodes }) => [...removedNodes]));
  });
  watcher.observe(document.body, { subtree: true, childList: true });

  // As core gives them now: other objects, and no body for one that isn't the newest.
  const again = shown.map((one) => ({ ...one, content: { version: "1" } }));
  has([saying("New here"), ...again], { lastAt: LATER, arrived: 2 });
  await says("kiaora");
  expect(cards()).toHaveLength(4);
  expect(cards().slice(0, 3)).toEqual(before);
  expect(before.map((card) => card.outerHTML)).toEqual(looks);
  expect(texts()[3]).toBe("New here");
  expect(screen.getByTitle("Message from Someone")).toBe(frame);
  expect(document.activeElement).toBe(toggle);
  expect(scrolls.map((one) => one.mock.calls.length)).toEqual([0, 0]);
  expect(world.paths().filter((path) => path.includes("/messages/"))).toHaveLength(calls);
  expect(moved).toEqual([]);
  watcher.disconnect();
});

test("what a new email shows doesn't scroll the page either", async () => {
  await show();
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
  const body = { text: "Hi", html: "<p>Hi</p>" };
  comes("", { content: { version: "1", body } });
  await says("kiaora");
  await after(() => fireEvent.load(screen.getByTitle("Message from Someone")));
  expect(scroll).not.toHaveBeenCalled();
});

test("one that is late is added at the bottom too, and one that core left off stays", async () => {
  await show();
  has([second, saying("Late", { sortAt: "2026-12-29T00:00:00Z" })], {}, true);
  await says("kiaora");
  expect(texts().at(-1)).toBe("Late");
  expect(cards()).toHaveLength(3);
  expect(screen.queryByRole("button", { name: /older/ })).toBeNull();
});

const at = (minute: number) => ({ sortAt: `2026-12-30T00:${minute}:00Z`, seen: false });

test("if more came than core gives at once, those between come too", async () => {
  world.most = 2;
  await show([saying("Two", at(12)), saying("One", at(11))]);
  const [two, one] = world.reads.get("kiaora")?.messages ?? [];
  const came = [15, 14, 13].map((minute) => saying(`At ${minute}`, at(minute)));
  has([...came, ...(two && one ? [two, one] : [])], { lastAt: LATER, arrived: 5 });
  await says("kiaora");
  expect(texts()).toEqual(["One", "Two", "At 13", "At 14", "At 15"]);
  expect(screen.queryByRole("button", { name: /older/ })).toBeNull();
});

test.each([
  ["names it", ["another", "kiaora"], 1],
  ["can't say which", [], 1],
  ["names only others", ["another"], 0],
])("a message that %s", async (_name, threads, times) => {
  await show();
  const before = asked();
  await says(...threads);
  await wait(10_000);
  expect(asked() - before).toBe(times);
});

test.each([
  ["to the tab", (tab: Tab) => tab.comeBack()],
  ["from a window beside it", (tab: Tab) => tab.focus()],
])("coming back %s shows what is new", async (_name, back) => {
  const tab = await show();
  comes();
  await after(() => back(tab));
  expect(texts().at(-1)).toBe("The third");
});

test("one fetch at a time, at least 2 seconds apart, and none for a tab that nobody sees", async () => {
  const tab = await show();
  const before = asked();
  let give: ((answer: Response) => void) | undefined;
  world.next.set(CALL, () => new Promise((resolve) => (give = resolve)));
  await says("kiaora");
  await says("kiaora");
  await says("kiaora");
  await wait(5_000);
  expect(asked() - before).toBe(1);
  comes();
  await after(() => give?.(Response.json(world.reads.get("kiaora"))));
  expect(asked() - before).toBe(2);
  await says("kiaora");
  await wait(1_900);
  expect(asked() - before).toBe(2);
  await wait(200);
  expect(asked() - before).toBe(3);

  const away = vi.spyOn(page, "visibilityState", "get").mockReturnValue("hidden");
  await says("kiaora");
  await wait(60_000);
  expect(asked() - before).toBe(3);
  away.mockRestore();
  await after(() => tab.comeBack());
  expect(asked() - before).toBe(4);
});

test("an answer for a thread that the user has left changes nothing", async () => {
  await show();
  let give: ((answer: Response) => void) | undefined;
  world.next.set(CALL, () => new Promise((resolve) => (give = resolve)));
  await says("kiaora");
  await after(() => fireEvent.click(within(screen.getByRole("main")).getByRole("link")));
  await after(() => give?.(Response.json(world.reads.get("kiaora"))));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sweep");
});

test("a quiet fetch that fails leaves the thread as it is, and the next one can work", async () => {
  await show();
  const shown = document.body.innerHTML;
  world.next.set(CALL, noNetwork);
  await says("kiaora");
  expect(document.body.innerHTML).toBe(shown);
  comes();
  await wait(2_000);
  await says("kiaora");
  expect(cards()).toHaveLength(3);
});

test("a thread that is gone says so", async () => {
  await show();
  world.reads.delete("kiaora");
  await says("kiaora");
  expect(screen.getByRole("alert").textContent).toBe("This conversation isn’t there any more.");
  expect(screen.queryAllByRole("article")).toEqual([]);
});

test("a thread that was moved elsewhere stays open, and says where it is", async () => {
  await show(undefined, { place: "now" });
  const before = here();
  has([second, first], { place: "archive" });
  await says("kiaora");
  expect(cards()).toHaveLength(2);
  expect(here()).not.toBe(before);
  expect(here()).toContain("Archive");
});

test("a new message is marked seen once the user has scrolled to it", async () => {
  await show();
  comes();
  await says("kiaora");
  await wait(60_000);
  // Only its edge.
  await scrollToIt(0.2);
  expect(world.marks).toEqual([]);
  await scrollToIt();
  await scrollToIt();
  expect(world.marks).toEqual([inSight()]);
  await wait(3_000);
  await says("kiaora");
  await scrollToIt();
  expect(world.marks).toHaveLength(1);
  expect(world.changes).toEqual([]);
});

test("a new message is marked seen too, while core hasn't answered an older mark", async () => {
  let give: (() => void) | undefined;
  const wanted = new Promise<void>((resolve) => {
    give = resolve;
  });
  const older = thread({ id: "kiaora", seen: true, lastAt: BEFORE });
  world.next.set("/v1/accounts/madeup1/threads:modify", async () => {
    await wanted;
    return Response.json({ threads: [{ id: "kiaora", thread: older }] });
  });
  await show([saying("The second", { seen: false }), first], { seen: false });
  comes();
  await says("kiaora");
  await scrollToIt();
  expect(world.changes).toEqual([{ id: "kiaora", seen: true, arrived: 1 }]);
  expect(world.marks).toEqual([]);
  await after(() => give?.());
  expect(world.marks).toEqual([inSight()]);
  expect(world.changes).toHaveLength(1);
});

test("a new message in a tab that nobody sees counts only once they come back and it is in sight", async () => {
  await show();
  const tab = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  comes();
  await says("kiaora");
  await scrollToIt();
  expect(texts()).toContain("The third");
  expect(world.marks).toEqual([]);

  tab.mockReturnValue("visible");
  await after(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(world.marks).toEqual([]);
  await scrollToIt();
  expect(world.marks).toHaveLength(1);
});

test("a move covers a new message only once the user has scrolled to it", async () => {
  await show();
  comes();
  await says("kiaora");
  await press("Trash");
  expect(world.changes).toEqual([{ id: "kiaora", place: "trash", arrived: 1 }]);
});

test("a move after that covers it", async () => {
  await show();
  comes("The third", {}, { seen: true });
  await says("kiaora");
  await scrollToIt();
  await press("Trash");
  expect(world.changes).toEqual([{ id: "kiaora", place: "trash", arrived: 2 }]);
});

test("a suspect one waits for Show it anyway", async () => {
  await show();
  comes("Pay now", { suspect: true });
  await says("kiaora");
  await scrollToIt();
  await wait(3_000);
  // Another fetch in between changes nothing of that.
  await says("kiaora");
  expect(world.marks).toEqual([]);
  await press("Show it anyway");
  expect(world.marks).toEqual([inSight()]);
  expect(world.changes).toEqual([]);
});

test.each([
  ["with nothing new", () => has([second, first], { seen: false })],
  [
    "with only a new message from the user",
    () => comes("My answer", { direction: "out", seen: true }),
  ],
])("a thread that was marked unseen elsewhere stays so, %s", async (_name, change) => {
  await show(undefined, { seen: false });
  expect(world.changes).toHaveLength(1);
  change();
  await says("kiaora");
  await scrollToIt();
  await wait(5_000);
  expect(world.changes).toHaveLength(1);
});

/** The notice of what is further down, if there is one. */
const notice = () => screen.queryByRole("button", { name: /below$/ })?.textContent;
/** What a screen reader says of it. */
const status = () => within(screen.getByRole("main")).getByRole("status");
const spoken = () => status().textContent;
/** So many new ones came, each after the others. */
const come = (many: number) => {
  const came = Array.from({ length: many }, (_, nth) =>
    saying(`New ${nth + 1}`, { id: `new${nth + 1}`, seen: false }),
  );
  has([...came.toReversed(), second, first], { seen: false, lastAt: LATER });
  return says("kiaora");
};
/** The user scrolls until the first line of this card is in sight. */
const scrollToCard = (nth: number) =>
  after(() => awaited.get(cards()[nth]?.querySelector("h2") ?? document.body)?.(1));

test("a new message further down is told of, until it is in sight", async () => {
  await show();
  const { activeElement } = document;
  expect([notice(), spoken()]).toEqual([undefined, ""]);
  await come(1);
  expect([notice(), spoken()]).toEqual(["New message below", "New message below"]);
  expect(document.activeElement).toBe(activeElement);
  await scrollToIt(0.2);
  expect(notice()).toBe("New message below");
  await scrollToIt();
  expect([notice(), spoken()]).toEqual([undefined, ""]);
  await wait(3_000);
  await come(2);
  expect([notice(), spoken()]).toEqual(["New message below", "New message below"]);
});

test("it counts those that haven't been in sight, and a screen reader hears only of more", async () => {
  await show();
  await come(1);
  await wait(3_000);
  await come(3);
  expect([notice(), spoken()]).toEqual(["3 new messages below", "3 new messages below"]);
  await scrollToCard(2);
  expect([notice(), spoken()]).toEqual(["2 new messages below", "3 new messages below"]);
  expect(world.marks).toEqual([]);
  await wait(3_000);
  const before = status().firstChild;
  await come(4);
  expect([notice(), spoken()]).toEqual(["3 new messages below", "3 new messages below"]);
  // The same words are heard again only if they are put in again.
  expect(status().firstChild).not.toBe(before);
  await scrollToCard(5);
  expect([notice(), spoken()]).toEqual([undefined, ""]);
  expect(world.marks.map(({ messages }) => messages)).toEqual([["new4", "new3", "new2", "new1"]]);
});

test("older messages that come above don't count as new, and leave the notice as it was", async () => {
  const whole = [5, 4, 3, 2, 1].map((minute) =>
    saying(`At ${minute}`, { sortAt: `2026-12-30T00:0${minute}:00Z` }),
  );
  world.most = 2;
  await show(whole.slice(2));
  world.most = 3;
  has(whole, { seen: false, lastAt: LATER });
  await says("kiaora");
  await scrollToCard(2);
  expect([texts().slice(-1), notice()]).toEqual([["At 5"], "New message below"]);
  await press("Show older messages");
  expect(texts()).toHaveLength(5);
  expect([notice(), spoken()]).toEqual(["New message below", "2 new messages below"]);
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
  await press("New message below");
  expect(scroll.mock.instances).toEqual([cards()[4]]);
  await scrollToCard(4);
  expect(notice()).toBeUndefined();
});

test("a new message that is in sight as it arrives is never told of", async () => {
  await show();
  const told: (string | undefined)[] = [];
  const watcher = new MutationObserver(() => told.push(notice()));
  watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
  arrivesInSight = true;
  await come(1);
  watcher.disconnect();
  expect(cards()).toHaveLength(3);
  expect(told.length).toBeGreaterThan(0);
  expect(told.every((one) => one === undefined)).toBe(true);
});

test("an answer from the user, sent from elsewhere, is told of too", async () => {
  await show();
  comes("My answer", { direction: "out", seen: true });
  await says("kiaora");
  expect(notice()).toBe("New message below");
});

test.each([
  ["smoothly", false, "smooth"],
  ["at once, for somebody who wants less motion", true, "auto"],
])("pressing it goes to the first one that wasn't in sight, %s", async (_name, less, behavior) => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: less && query === "(prefers-reduced-motion: reduce)",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  await show();
  await come(3);
  await scrollToCard(2);
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
  await press("2 new messages below");
  expect(scroll.mock.instances).toEqual([cards()[3]]);
  expect(scroll).toHaveBeenCalledWith({ behavior });
  expect(cards()[3]?.contains(document.activeElement)).toBe(true);
  await scrollToCard(3);
  await press("New message below");
  expect(scroll.mock.instances[1]).toBe(cards()[4]);
});

test("if it had the focus as it went, the new message has it", async () => {
  await show();
  await come(1);
  screen.getByRole("button", { name: "New message below" }).focus();
  await scrollToIt();
  expect(cards()[2]?.contains(document.activeElement)).toBe(true);
});

test("it goes with the thread", async () => {
  await show();
  await come(1);
  await after(() => fireEvent.click(within(screen.getByRole("main")).getByRole("link")));
  expect(notice()).toBeUndefined();
});
