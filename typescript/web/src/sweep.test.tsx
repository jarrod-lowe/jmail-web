import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Thread } from "./core";
import { account, device, message, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** Going through Sweep a few threads at a time, through the real screens. */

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
/** The newest is first. */
const range = (newest: number, oldest: number) =>
  Array.from({ length: newest - oldest + 1 }, (_, nth) => T(newest - nth));
const names = (newest: number, oldest: number) =>
  range(newest, oldest).map(({ subject }) => subject);

/** What core has in Sweep from now on. */
function coreHas(sweep: Thread[]): void {
  const [home, ...others] = world.accounts;
  const isHome = home?.id === "home";
  world.accounts = [
    account({ id: "home", name: "Home", threads: sweep }),
    ...(isHome ? others : []),
  ];
  for (const one of sweep) {
    world.reads.set(one.id, { thread: one, messages: [message()], more: false });
  }
}

async function start(path = "/"): Promise<void> {
  const phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}
async function open(sweep: Thread[], path = "/"): Promise<void> {
  coreHas(sweep);
  await start(path);
}

const press = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("button", { name })));
const follow = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("link", { name })));
async function move(subject: string, place: string): Promise<void> {
  await press(`Move: ${subject}`);
  await press(place);
}
const cards = () =>
  [...document.querySelectorAll("main .row .subject bdi")].map((one) => one.textContent);
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const problem = () => document.querySelector(".moved [role=alert]")?.textContent;
/** What is over the cards of a batch. */
const next = () => document.querySelector(".next")?.textContent;
const focused = () => document.activeElement?.textContent;
/** What can be done with the rest of a batch. */
const rest = () => {
  const box = document.querySelector<HTMLElement>(".rest");
  return box
    ? [
        within(box).getByRole("heading").textContent,
        ...within(box)
          .getAllByRole("button")
          .map((one) => one.textContent),
      ]
    : undefined;
};
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const lost = () => {
  throw new TypeError("no network");
};
const club = () => within(screen.getByRole("region", { name: /^Club/ }));
const refused = () => new Response(null, { status: 409 });
const asked = () => world.paths().filter((path) => path === LIST).length;

test("Sweep shows a few threads, and the tab says how many there are", async () => {
  await open(range(20, 1));
  expect(cards()).toEqual(names(20, 11));
  expect(next()).toBeUndefined();
  expect(rest()).toEqual([
    "Don’t need these 10?",
    "Archive these 10",
    "Leave them and show the next 10",
  ]);
  expect(screen.getByRole("link", { name: /^Sweep/ }).textContent).toBe("Sweep 20 conversations");
  expect(button(/older/)).toBeNull();
  expect(screen.getByRole("region", { name: "Don’t need these 10?" })).toBeTruthy();
});

test("with one thread, and with one in the next batch, the words are for one", async () => {
  await open(range(14, 1));
  for (let minute = 14; minute > 8; minute -= 1) {
    await move(`T${minute}`, "Desk");
  }
  expect(cards()).toEqual(["T8"]);
  expect(rest()).toEqual([
    "Don’t need this one?",
    "Archive this one",
    "Leave it and show the next 7",
  ]);
  coreHas([T(8), T(7)]);
  await press("Refresh");
  expect(rest()?.at(-1)).toBe("Leave it and show the next one");
  await press("Leave it and show the next one");
  expect(line()).toBe("Left in Sweep for later: T8");
  expect(next()).toBe("Here is the next one");
});

test("Archive these moves the rest, and nothing else, and the next batch starts at its top", async () => {
  const scroll = vi.spyOn(window, "scrollTo");
  await open(range(20, 1).map((one) => ({ ...one, unread: true })));
  await move("T20", "Now");
  world.changes.length = 0;
  await press("Archive these 9");
  // Whether they are read then is up to the rules.
  expect(world.changes).toEqual(
    range(19, 11).map(({ id, arrived }) => ({ id, arrived, place: "archive" })),
  );
  expect(world.paths().filter((path) => path === MODIFY)).toHaveLength(2);
  expect(line()).toBe("Moved 9 to Archive");
  expect(cards()).toEqual(names(10, 1));
  expect(next()).toBe("Here are the next 10");
  expect(focused()).toBe("Here are the next 10");
  expect(scroll).toHaveBeenLastCalledWith(0, 0);
  expect(rest()).toEqual(["Don’t need these 10?", "Archive these 10"]);
});

test("Undo brings back the batch, with the focus on a card of it, and no other threads", async () => {
  await open(range(20, 1));
  await move("T20", "Now");
  await press("Archive these 9");
  await press("Undo");
  expect(line()).toBe("Moved 9 back to Sweep");
  expect(cards()).toEqual(names(19, 11));
  expect(next()).toBeUndefined();
  expect(document.activeElement?.querySelector(".subject bdi")?.textContent).toBe("T19");
  await press("Archive these 9");
  expect(cards()).toEqual(names(10, 1));
});

test("one that stayed as new mail came in waits with the next batch", async () => {
  await open(range(20, 1));
  const newer = T(15, { arrived: 30, lastAt: T(30).lastAt });
  coreHas([newer, ...range(20, 1).filter(({ id }) => id !== "t15")]);
  await press("Archive these 10");
  expect(line()).toBe("Moved 9 to Archive. 1 stayed, as new mail came in");
  expect(cards()).toEqual(names(10, 1));
  await press("Show 1 new");
  expect(cards()).toEqual(["T15", ...names(10, 1)]);
  expect(document.activeElement?.querySelector(".subject bdi")?.textContent).toBe("T15");
});

test("the next batch comes after the last card has moved, and Undo goes back to that card", async () => {
  await open(range(14, 1));
  for (let minute = 14; minute >= 8; minute -= 1) {
    await move(`T${minute}`, "Desk");
  }
  expect(cards()).toEqual(names(7, 1));
  expect(focused()).toBe("Here are the next 7");
  await press("Undo");
  expect(cards()).toEqual(["T8"]);
  expect(document.activeElement?.querySelector(".subject bdi")?.textContent).toBe("T8");
});

test("it comes too if that card was moved from its open thread", async () => {
  await open(range(14, 1));
  for (let minute = 14; minute > 8; minute -= 1) {
    await move(`T${minute}`, "Desk");
  }
  await follow(/T8/);
  await press("Desk");
  expect(cards()).toEqual(names(7, 1));
  expect(focused()).toBe("Here are the next 7");
  await press("Undo");
  expect(cards()).toEqual(["T8"]);
});

test("those that are left come round after the others, and can be taken back", async () => {
  await open(range(20, 1));
  await press("Leave them and show the next 10");
  expect(world.changes).toEqual([]);
  expect(line()).toBe("Left 10 in Sweep for later");
  expect(cards()).toEqual(names(10, 1));
  expect(focused()).toBe("Here are the next 10");
  await press("Undo");
  expect(cards()).toEqual(names(20, 11));
  expect(line()).toBeUndefined();
  expect(document.activeElement?.querySelector(".subject bdi")?.textContent).toBe("T20");

  await press("Leave them and show the next 10");
  await press("Archive these 10");
  expect(cards()).toEqual(names(20, 11));
  expect(next()).toBe("Back to the ones you left");
  expect(rest()).toEqual(["Don’t need these 10?", "Archive these 10"]);
});

test("new mail waits over the batch until it is asked for", async () => {
  await open(range(20, 1));
  coreHas(range(22, 1));
  await press("Refresh");
  expect(cards()).toEqual(names(20, 11));
  expect(screen.getByRole("link", { name: /^Sweep/ }).textContent).toBe("Sweep 22 conversations");
  expect(rest()?.at(-1)).toBe("Leave them and show the next 12");
  await press("Show 2 new");
  expect(cards()).toEqual(names(22, 11));
  expect(button(/^Show/)).toBeNull();
  expect(rest()?.[1]).toBe("Archive these 12");
});

test("new mail that wasn't asked for is first in the next batch", async () => {
  await open(range(13, 1));
  coreHas(range(15, 1));
  await press("Refresh");
  await press("Archive these 13");
  expect(cards()).toEqual(["T15", "T14"]);
});

test("new mail in a thread that was left is new", async () => {
  await open(range(20, 1));
  await press("Leave them and show the next 10");
  const newer = T(15, { arrived: 30, lastAt: T(30).lastAt });
  coreHas([newer, ...range(20, 1).filter(({ id }) => id !== "t15")]);
  await press("Refresh");
  expect(cards()).toEqual(names(10, 1));
  await press("Show 1 new");
  expect(cards()).toEqual(["T15", ...names(10, 1)]);
});

test("the batch is still there after a thread and after another tab", async () => {
  await open(range(20, 1));
  await move("T18", "Desk");
  const had = names(20, 11).filter((name) => name !== "T18");
  coreHas([T(21), ...range(20, 1).filter(({ id }) => id !== "t18")]);
  await follow(/T17/);
  await follow("Sweep");
  expect(cards()).toEqual(had);
  await follow(/^Now/);
  await follow(/^Sweep/);
  await press("Refresh");
  expect(cards()).toEqual(had);
  expect(button("Show 1 new")).toBeTruthy();
});

test("a batch that ends by itself leaves the focus where it is", async () => {
  await open(range(20, 1));
  screen.getByRole("button", { name: "Refresh" }).focus();
  coreHas(range(10, 1));
  await press("Refresh");
  expect(next()).toBe("Here are the next 10");
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Refresh");
});

test("older threads are there in time for the next batch", async () => {
  world.most = 20;
  await open(range(60, 1));
  expect(cards()).toEqual(names(60, 49));
  // 12 show, and the next 12 need more than the 8 that came with them.
  expect(asked()).toBe(1);
  const found = [cards()];
  while (button(/^Archive these/)) {
    await press(/^Archive these/);
    found.push(cards());
  }
  expect(found.map((one) => one.length)).toEqual([12, 12, 12, 12, 12, 0]);
  expect(found.flat()).toEqual(names(60, 1));
});

test("if older threads can't be got, the batch goes on, and the next one says so", async () => {
  world.most = 13;
  world.next.set(LIST, lost);
  await open(range(26, 1));
  expect(cards()).toEqual(names(26, 14));
  expect(screen.queryByRole("alert")).toBeNull();
  await press("Leave them and show the next 13");
  expect(cards()).toEqual([]);
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get older ones.");
  expect(rest()).toBeUndefined();
  await press("Try again");
  expect(cards()).toEqual(names(13, 1));
  expect(focused()).toBe("Here are the next 13");
});

test("at the end there is a way to Now and Waiting, and new mail shows at once", async () => {
  await open(range(2, 1));
  await press("Archive these 2");
  const end = screen.getByRole("heading", { name: "That’s all the new mail" });
  expect(document.activeElement).toBe(end);
  expect(rest()).toBeUndefined();
  expect(screen.queryByText("There’s nothing here.")).toBeNull();
  expect(
    ["Go to Now", "Look at Waiting"].map((name) =>
      screen.getByRole("link", { name }).getAttribute("href"),
    ),
  ).toEqual(["/now", "/waiting/listen"]);
  coreHas([T(5)]);
  await press("Refresh");
  expect(cards()).toEqual(["T5"]);
  expect([next(), button(/^Show/)]).toEqual([undefined, null]);
  await move("T5", "Now");
  await follow("Go to Now");
  expect(new URL(tab.location.href).pathname).toBe("/now");
});

test("a double click is only for the batch that showed", async () => {
  await open(range(20, 1));
  const archive = screen.getByRole("button", { name: /^Archive/ });
  await after(() => {
    fireEvent.click(archive, { detail: 1 });
    fireEvent.click(archive, { detail: 2 });
  });
  expect(cards()).toEqual(names(10, 1));
});

test("Undo from the end brings back the batch", async () => {
  await open(range(2, 1));
  await press("Archive these 2");
  await press("Undo");
  expect(cards()).toEqual(["T2", "T1"]);
});

test("a move that core refused puts the card back in its batch", async () => {
  await open(range(3, 1));
  const newer = T(3, { arrived: 9, lastAt: T(9).lastAt });
  world.next.set(MODIFY, () =>
    Response.json({ threads: [{ id: "t3", thread: newer, problem: "conflict" }] }),
  );
  await move("T3", "Desk");
  expect(problem()).toBe("Something new came in, so this wasn’t moved: T3");
  expect(cards()).toEqual(["T3", "T2", "T1"]);
  expect(button(/^Show/)).toBeNull();
});

test("if none of a batch can be moved, it comes back, unless the user went on", async () => {
  await open(range(26, 1));
  const had = cards();
  world.next.set(MODIFY, refused);
  await press("Archive these 13");
  expect(problem()).toContain("13 may not have changed");
  expect([cards(), next()]).toEqual([had, undefined]);
  expect(focused()).toBe("Sweep");

  const answers: ((response: Response) => void)[] = [];
  world.next.set(MODIFY, () => new Promise((done) => void answers.push(done)));
  await press("Archive these 13");
  await move("T13", "Desk");
  await after(() => answers[0]?.(refused()));
  expect(cards()).toEqual(names(12, 1));
});

test("the last card comes back if it can't be moved", async () => {
  await open(range(14, 1));
  for (let minute = 14; minute > 8; minute -= 1) {
    await move(`T${minute}`, "Desk");
  }
  world.next.set(MODIFY, refused);
  await move("T8", "Desk");
  expect(problem()).toBe("Couldn’t move this: T8");
  expect(cards()).toEqual(["T8"]);
});

test("choosing is within the batch, and hides what is for all of it", async () => {
  await open(range(20, 1));
  await press("Choose: T20");
  expect(rest()).toBeUndefined();
  await press("Choose all");
  expect(screen.getAllByText("10 chosen")).toHaveLength(2);
  await press("Move");
  await press("Desk");
  expect(line()).toBe("Moved 10 to Desk");
  expect(cards()).toEqual(names(10, 1));
  expect(focused()).toBe("Here are the next 10");
  await press("Undo");
  expect(cards()).toEqual(names(20, 11));
});

test("each of several accounts has its own batch, and one Undo can be for both", async () => {
  coreHas(range(20, 1));
  world.accounts.push(account({ id: "club", name: "Club", threads: range(120, 101) }));
  await start();
  const shown = () =>
    cards()
      .map((name) => Number(name?.slice(1)) > 100)
      .filter(Boolean).length;
  expect([cards().length, shown()]).toEqual([20, 10]);
  await after(() => fireEvent.click(club().getByRole("button", { name: /^Leave/ })));
  expect(cards()).toEqual([...names(20, 11), ...names(110, 101)]);
  await press("Undo");
  const both = [...names(20, 11), ...names(120, 111)];
  expect(cards()).toEqual(both);
  await press("Choose: T20");
  await press("Choose all");
  await press("Trash");
  expect(cards()).toEqual([...names(10, 1), ...names(110, 101)]);
  await press("Undo");
  expect(cards()).toEqual(both);
});

test("with the mail of every account gone, there is one end", async () => {
  coreHas([T(1)]);
  world.accounts.push(account({ id: "club", name: "Club" }));
  await start();
  expect(screen.getByText("There’s nothing here.")).toBeTruthy();
  await press("Archive this one");
  expect(screen.getAllByText("That’s all the new mail")).toHaveLength(1);
});
