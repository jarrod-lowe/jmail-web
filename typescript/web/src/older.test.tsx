import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Thread } from "./core";
import { account, device, message, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** Older threads and older messages, through the real screens. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const LIST = "/v1/accounts/madeup1/threads";
const THREAD = `${LIST}/kiaora`;

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;
/** What the page waits to come near, and what to call then. */
let awaited: Map<Element, () => void>;
/** What is near as soon as the page waits for it. */
let isNear: boolean;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
  });
  world = services();
  world.live.works = true;
  world.most = 2;
  phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  awaited = new Map();
  isNear = false;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly #said: (entries: { isIntersecting: boolean; intersectionRatio: number }[]) => void;
      #at: Element | undefined;
      constructor(
        said: (entries: { isIntersecting: boolean; intersectionRatio: number }[]) => void,
      ) {
        this.#said = said;
      }
      observe(at: Element) {
        this.#at = at;
        const come = () => this.#said([{ isIntersecting: true, intersectionRatio: 1 }]);
        awaited.set(at, come);
        if (isNear) {
          come();
        }
      }
      disconnect() {
        if (this.#at) {
          awaited.delete(this.#at);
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
const follow = (name: string | RegExp) =>
  after(() => {
    fireEvent.click(screen.getByRole("link", { name }));
  });
const says = () =>
  after(() => world.live.publish("/madeup-live/changes/madeup1", '{"threads":[]}'));
/** The user scrolls to near the end. */
const scrollDown = () =>
  after(() => {
    for (const come of awaited.values()) {
      come();
    }
  });
const asked = (path = LIST) => world.paths().filter((one) => one === path).length;
const subjects = () =>
  [...document.querySelectorAll("a.thread .subject bdi")].map((one) => one.textContent);
const button = () => screen.queryByRole("button", { name: /older/i });
const noNetwork = () => {
  throw new TypeError("no network");
};

/** A thread for each of these minutes. */
const at = (minute: number, changes: Partial<Thread> = {}) =>
  thread({
    id: `at${minute}`,
    subject: `At ${minute}`,
    lastAt: `2026-12-30T00:${String(minute).padStart(2, "0")}:00Z`,
    ...changes,
  });
/** Core has these in Desk. Sweep shows a few at a time, and sweep.test.tsx has how older ones come there. Now comes whole. */
const has = (...minutes: number[]) => {
  world.accounts = [account()];
  world.elsewhere.set(
    "madeup1",
    minutes.map((minute) => at(minute, { place: "desk" })),
  );
};
/** What an answer waits for, so that something else can come before it. */
function hold(path: string, answer: unknown) {
  let give: (() => void) | undefined;
  const waits = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(path, async () => {
    await waits;
    return Response.json(answer);
  });
  return () => after(() => give?.());
}

async function show(path = "/waiting/desk"): Promise<Tab> {
  const tab = phone.openTab(`${ORIGIN}${path}`);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await after(() => void session.open());
  // Enough for what follows the start, and for the next fetch to begin at once.
  await wait(10_000);
  return tab;
}

test("older ones come when the user is near the end, until there are no more", async () => {
  has(9, 8, 7, 6, 5);
  await show();
  expect(subjects()).toEqual(["At 9", "At 8"]);
  const before = asked();
  await scrollDown();
  expect(subjects()).toEqual(["At 9", "At 8", "At 7", "At 6"]);
  await scrollDown();
  expect(subjects()).toEqual(["At 9", "At 8", "At 7", "At 6", "At 5"]);
  expect(button()).toBeNull();
  expect(asked()).toBe(before + 2);
});

test("if the end is still near after some came, more come by themselves", async () => {
  has(9, 8, 7, 6, 5);
  isNear = true;
  await show();
  expect(subjects()).toHaveLength(5);
});

test("a page with nothing on it, but with more after it, isn't the end", async () => {
  has(9, 8, 7);
  await show();
  const before = asked();
  const next = String(Date.parse("2026-12-30T00:08:00Z")).padStart(15, "0");
  world.next.set(LIST, () => Response.json({ threads: [], more: true, next: `${next}-at8` }));
  await scrollDown();
  expect(subjects()).toEqual(["At 9", "At 8", "At 7"]);
  expect(asked()).toBe(before + 2);
});

test("older ones that couldn't be got say so, and only the user tries again", async () => {
  has(9, 8, 7);
  await show();
  const before = asked();
  world.next.set(LIST, noNetwork);
  await scrollDown();
  await wait(60_000);
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get older ones.");
  expect(asked()).toBe(before + 1);
  await press("Try again");
  expect(subjects()).toEqual(["At 9", "At 8", "At 7"]);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("with several accounts, each gets its own older ones, and only by its button", async () => {
  has(9, 8, 7);
  world.accounts.push(account({ id: "club", name: "Club" }));
  world.elsewhere.set(
    "club",
    [5, 4, 3].map((minute) => at(minute, { place: "desk" })),
  );
  isNear = true;
  await show();
  const before = asked();
  expect(subjects()).toHaveLength(4);
  const club = screen.getByRole("region", { name: /^Club/ });
  const older = within(club).getByRole("button", { name: "Show older" });
  older.focus();
  await after(() => fireEvent.click(older));
  expect(subjects()).toEqual(["At 9", "At 8", "At 5", "At 4", "At 3"]);
  // The button is gone, so the focus is on the first that came.
  expect(document.activeElement?.textContent).toContain("At 3");
  expect(asked()).toBe(before);
});

test("a change keeps all that was loaded, and gets it again from the newest", async () => {
  has(9, 8, 7, 6, 5, 4);
  await show();
  await scrollDown();
  world.calls.length = 0;
  has(12, 11, 10, 9, 8, 6, 5, 4);
  await says();
  // As many as there were, with none missing between two pages, and what is gone isn't there.
  expect(subjects()).toEqual(["At 12", "At 11", "At 10", "At 9"]);
  expect([asked("/v1/startup"), asked()]).toEqual([1, 2]);
  await scrollDown();
  await scrollDown();
  expect(subjects().slice(4)).toEqual(["At 8", "At 6", "At 5", "At 4"]);
});

test("the list changes only once all of it is there", async () => {
  has(9, 8, 7, 6);
  await show();
  await scrollDown();
  const give = hold(LIST, {
    threads: [10, 9, 8, 7].map((minute) => at(minute, { place: "desk" })),
    more: false,
  });
  has(10, 9, 8, 7);
  await says();
  expect(subjects()).toEqual(["At 9", "At 8", "At 7", "At 6"]);
  await give();
  expect(subjects()).toEqual(["At 10", "At 9", "At 8", "At 7"]);
});

test("a longer list is fetched less often", async () => {
  has(9, 8, 7, 6, 5);
  await show();
  await scrollDown();
  await scrollDown();
  await says();
  const before = asked("/v1/startup");
  await says();
  await wait(5_900);
  expect(asked("/v1/startup")).toBe(before);
  await wait(200);
  expect(asked("/v1/startup")).toBe(before + 1);
});

test("older ones that were asked for before the list changed don't leave a gap", async () => {
  has(9, 8, 7, 6);
  await show();
  const give = hold(LIST, {
    threads: [7, 6].map((minute) => at(minute, { place: "desk" })),
    more: false,
  });
  await scrollDown();
  expect(button()?.textContent).toBe("Getting older ones…");
  has(12, 11, 10, 9, 8, 7, 6);
  await says();
  expect(subjects()).toEqual(["At 12", "At 11"]);
  await give();
  expect(subjects()).toEqual(["At 12", "At 11", "At 10", "At 9"]);
});

test("the user's own move changes what was loaded later too", async () => {
  has(9, 8, 7, 6);
  await show();
  await scrollDown();
  await press("Move: At 6");
  await press("Think");
  expect(subjects()).toEqual(["At 9", "At 8", "At 7"]);
});

test("a list is as it was after a thread, and starts from its newest after another list", async () => {
  has(9, 8, 7, 6);
  world.reads.set("at6", {
    thread: at(6, { place: "desk" }),
    messages: [message()],
    more: false,
  });
  await show();
  await scrollDown();
  const scroll = vi.spyOn(window, "scrollTo");
  vi.stubGlobal("scrollY", 700);
  fireEvent.scroll(window);
  await follow(/At 6/);
  vi.stubGlobal("scrollY", 0);
  await follow("Desk");
  expect(subjects()).toHaveLength(4);
  expect(scroll).toHaveBeenLastCalledWith(0, 700);
  await follow(/^Sweep/);
  await follow(/^Waiting/);
  expect(subjects()).toEqual(["At 9", "At 8"]);
  expect(scroll).toHaveBeenLastCalledWith(0, 0);
});

test("older ones that come after the user has left the list change nothing", async () => {
  has(9, 8, 7);
  await show();
  const give = hold(LIST, { threads: [at(7, { place: "desk" })], more: false });
  await scrollDown();
  await follow(/^Sweep/);
  await follow(/^Waiting/);
  await give();
  expect(subjects()).toEqual(["At 9", "At 8"]);
  expect(button()?.textContent).toBe("Show older");
});

const texts = () =>
  screen.getAllByRole("article").map((card) => card.querySelector(".text")?.textContent);

/** The newest is first. */
function reads(...minutes: number[]): void {
  const messages = minutes.map((minute) =>
    message({
      id: `at${minute}`,
      sortAt: `2026-12-30T00:${String(minute).padStart(2, "0")}:00Z`,
      content: { version: "1", body: { text: `At ${minute}` } },
      seen: false,
    }),
  );
  world.reads.set("kiaora", { thread: thread({ id: "kiaora" }), messages, more: false });
}

/** Opens it. That marked them all seen, and they are unseen again, so that older ones are unfolded as they come. */
async function openThread(...minutes: number[]): Promise<void> {
  reads(...minutes);
  await show("/threads/madeup1/kiaora");
  reads(...minutes);
}

test("older messages come above, and what is on the screen stays where it is", async () => {
  await openThread(9, 8, 7, 6, 5);
  expect(texts()).toEqual(["At 8", "At 9"]);
  // Each message is 100 high, below 50 of what is above them.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function top(
    this: Element,
  ) {
    const nth = screen.getAllByRole("article").findIndex((one) => one === this);
    return new DOMRect(0, 50 + nth * 100, 0, 100);
  });
  const scrolls = vi.spyOn(window, "scrollBy").mockReturnValue();
  // It measures at each new screen.
  await says();
  await press("Show older messages");
  expect(texts()).toEqual(["At 6", "At 7", "At 8", "At 9"]);
  expect(scrolls.mock.calls).toEqual([[0, 200]]);
  screen.getByRole("button", { name: "Show older messages" }).focus();
  await press("Show older messages");
  expect(texts()).toEqual(["At 5", "At 6", "At 7", "At 8", "At 9"]);
  expect(scrolls.mock.calls).toEqual([
    [0, 200],
    [0, 100],
  ]);
  expect(button()).toBeNull();
  expect(document.activeElement).toBe(
    within(screen.getAllByRole("article")[0] ?? document.body).getAllByRole("button")[0],
  );
});

test("a message that comes in after the older ones is at the bottom, and they stay", async () => {
  await openThread(9, 8, 7, 6);
  await press("Show older messages");
  reads(10, 9, 8, 7, 6);
  await says();
  expect(texts()).toEqual(["At 6", "At 7", "At 8", "At 9", "At 10"]);
  expect(button()).toBeNull();
});

test("older messages that couldn't be got say so, and can be tried again", async () => {
  await openThread(9, 8, 7);
  world.next.set(THREAD, noNetwork);
  await press("Show older messages");
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get older messages.");
  expect(texts()).toEqual(["At 8", "At 9"]);
  await press("Try again");
  expect(texts()).toEqual(["At 7", "At 8", "At 9"]);
});

test("older messages that come after the thread was left change nothing", async () => {
  await openThread(9, 8, 7);
  const { messages } = world.reads.get("kiaora") ?? { messages: [] };
  const give = hold(THREAD, { thread: thread({ id: "kiaora" }), messages, more: false });
  await press("Show older messages");
  expect(button()?.textContent).toBe("Getting older messages…");
  await follow("Sweep");
  await give();
  expect(screen.queryAllByRole("article")).toEqual([]);
});
