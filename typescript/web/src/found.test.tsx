import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Message, Thread } from "./core";
import {
  account,
  device,
  result,
  message,
  ORIGIN,
  results,
  SAVED,
  services,
  type Tab,
  thread,
} from "./fakes";
import { createSession } from "./session";

/** Searching by text, through the real screens. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const SEARCH = "/v1/accounts/home/search";
const MODIFY = "/v1/accounts/home/threads:modify";
const WHERE = "/everything/search";

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
  });
  vi.setSystemTime(new Date("2027-01-01T00:20:00Z"));
  world = services();
  world.live.works = true;
  phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  world.accounts = [account({ id: "home", name: "Home", threads: [bike] })];
  world.elsewhere.set("home", [roof, shed, leak]);
  for (const one of [bike, roof, shed, leak]) {
    world.reads.set(one.id, {
      thread: one,
      messages: [message({ id: `of${one.id}` })],
      more: false,
    });
  }
  world.finds.set("home", results(shed, roof, leak));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const day = (date: number) => `2026-12-${date}T00:00:00Z`;
const bike = thread({ id: "bike", subject: "Bike", lastAt: day(30), seen: false });
const roof = thread({ id: "roof", subject: "Roof quote", lastAt: day(29), place: "desk" });
const shed = thread({
  id: "shed",
  subject: "Shed",
  lastAt: day(11),
  place: "archive",
  seen: false,
});
const leak = thread({ id: "leak", subject: "Leak", lastAt: day(20), place: "think" });

const wait = (time: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(time);
  });
const after = (what: () => unknown) =>
  act(async () => {
    what();
    await vi.advanceTimersByTimeAsync(0);
  });
async function show(path = "/", tab = phone.openTab(ORIGIN + path)): Promise<Tab> {
  const session = createSession(page, tab);
  render(<App session={session} />);
  await after(() => void session.open());
  // Enough for what follows the start, and for the next fetch to begin at once.
  await wait(5_000);
  return tab;
}

const press = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("button", { name })));
const follow = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("link", { name })));
const leave = () => after(() => fireEvent.click(document.querySelector(".back") ?? document.body));
const box = () => screen.getByRole<HTMLInputElement>("searchbox", { name: "Search all mail" });
const type = (text: string) => after(() => fireEvent.change(box(), { target: { value: text } }));
/** What Enter and the key of a phone's keyboard do. */
const enter = () => after(() => fireEvent.submit(box().form ?? box()));
async function find(text = "roof"): Promise<void> {
  await type(text);
  await enter();
}
const cards = () =>
  screen
    .queryAllByRole("button", { name: /^Move: / })
    .map((one) => one.getAttribute("aria-label")?.slice(6));
const wheres = () => [...document.querySelectorAll(".where")].map((one) => one.textContent);
const says = () => [...document.querySelectorAll(".found")].map((one) => one.textContent);
const alerts = () => screen.queryAllByRole("alert").map((one) => one.textContent);
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const at = (tab: Tab) => new URL(tab.location.href).pathname;
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const searches = () => world.searched.length;
const startups = () => world.paths().filter((path) => path === "/v1/startup").length;
const moveTo = async (subject: string, place: string) => {
  await press(`Move: ${subject}`);
  await press(place);
};
/** Core's answer after too many searches. It says when the next hour starts, unless something is wrong. */
const limited =
  (isSaid = true) =>
  () =>
    Response.json(
      { error: { kind: "rateLimited" } },
      {
        status: 429,
        headers: isSaid ? { "retry-after": String(3_600 - ((Date.now() / 1_000) % 3_600)) } : {},
      },
    );
const fail = () => new Response(null, { status: 500 });
/** An answer that the test gives when it wants to. */
function later(given: unknown, path = SEARCH) {
  let give: (() => void) | undefined;
  const waits = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(path, async () => {
    await waits;
    return Response.json(given);
  });
  return () => after(() => give?.());
}

test("the button goes to Everything from any page, with the cursor in the box", async () => {
  const tab = await show();
  expect(screen.queryByRole("searchbox")).toBeNull();
  await press("Search");
  expect([at(tab), document.activeElement]).toEqual(["/everything", box()]);
  await follow(/Roof quote/);
  expect(screen.queryByRole("searchbox")).toBeNull();
  await press("Search");
  expect([at(tab), document.activeElement]).toEqual(["/everything", box()]);
  await after(() => tab.goTo(`${ORIGIN}/rules`));
  await press("Menu");
  await follow("Rules");
  await press("Search");
  expect([at(tab), document.activeElement]).toEqual(["/everything", box()]);
  expect(searches()).toBe(0);
});

test.each(["/everything", "/everything/unseen", "/everything/trash", "/everything/label/lb_a"])(
  "the box is at the top of %s, and the button puts the cursor in it",
  async (path) => {
    world.labels.set("home", [{ id: "lb_a", name: "A" }]);
    const tab = await show(path);
    const [first] = document.querySelectorAll("main > :not(h1)");
    expect(first).toBe(box().closest("search"));
    await press("Search");
    expect([at(tab), document.activeElement]).toEqual([path, box()]);
  },
);

test("the box is for a phone's keyboard, and the browser keeps nothing of it", async () => {
  await show("/everything");
  expect(
    ["type", "enterkeyhint", "autocomplete", "maxlength", "placeholder", "name"].map((name) =>
      box().getAttribute(name),
    ),
  ).toEqual(["search", "search", "off", "1000", "Search all mail", null]);
});

test("nothing is searched while the user types, or for only spaces", async () => {
  const tab = await show("/everything");
  await type("roof");
  await wait(60_000);
  expect(searches()).toBe(0);
  await find("   ");
  expect([searches(), at(tab)]).toEqual([0, "/everything"]);
  await find(" roof quote ");
  expect(world.searched).toEqual([["home", "roof quote"]]);
});

test("what it finds is in core's order, with the place and the labels of each", async () => {
  world.labels.set("home", [{ id: "lb_a", name: "Bach" }]);
  const labelled = { ...roof, labels: [{ id: "lb_a", by: "you", at: day(1) }] };
  world.finds.set("home", results(shed, labelled, leak));
  const tab = await show("/everything");
  await find();
  expect([title(), at(tab)]).toEqual(["Search", WHERE]);
  expect(cards()).toEqual(["Shed", "Roof quote", "Leak"]);
  expect(wheres()).toEqual(["In Archive", "In DeskLabel: Bach", "In Think"]);
  expect(says()).toEqual(["3 conversations, the best match first"]);
  expect(box().value).toBe("roof");
  const parts = within(screen.getByRole("navigation", { name: "Everything" }));
  expect(parts.getAllByRole("link").map((one) => one.getAttribute("aria-current"))).toEqual(
    Array.from({ length: 6 }, () => null),
  );
  const tabs = within(screen.getByRole("navigation", { name: "Lists" }));
  const everything = tabs.getByRole("link", { name: "Everything" });
  expect(everything.getAttribute("aria-current")).toBe("page");
});

test("it says that it searches, and a later search takes the place of one on its way", async () => {
  await show("/everything");
  const first = later(results(leak));
  await find("leak");
  expect(says()).toEqual(["Searching…"]);
  const second = later(results(roof));
  await find("roof");
  await first();
  expect([says(), cards(), box().value]).toEqual([["Searching…"], [], "roof"]);
  await second();
  expect([says(), cards()]).toEqual([["1 conversation"], ["Roof quote"]]);
});

test("a card that is only close in meaning says so", async () => {
  world.finds.set("home", {
    results: [result(roof), result(leak, { foundBy: ["meaning"] })],
    searchedByMeaning: true,
  });
  await show("/everything");
  await find();
  expect(wheres()).toEqual(["In Desk", "In Think· Close in meaning"]);
});

test("if none has the words, the line says so, and the cards don't", async () => {
  world.finds.set("home", {
    results: [roof, leak].map((one) => result(one, { foundBy: ["meaning"] })),
    searchedByMeaning: true,
  });
  await show("/everything");
  await find();
  expect(says()).toEqual(["Nothing has these words. These are the closest in meaning."]);
  expect(wheres()).toEqual(["In Desk", "In Think"]);
});

test("with nothing found it says so, and if it searched only the words, that too", async () => {
  world.finds.set("home", { results: [], searchedByMeaning: false });
  await show("/everything");
  await find();
  expect(says()).toEqual([
    "No email matches this.",
    "Only the words were searched just now. Searching again later may find more.",
  ]);
  expect(document.body.textContent).not.toContain("There’s nothing here.");
});

test("the cross empties the box, and goes back to Everything with the cursor in it", async () => {
  const tab = await show("/everything/unseen");
  expect(screen.queryByRole("button", { name: "Clear the search" })).toBeNull();
  await type("roof");
  await press("Clear the search");
  expect([at(tab), box().value, document.activeElement]).toEqual(["/everything", "", box()]);
  await find();
  await press("Clear the search");
  expect([at(tab), box().value, document.activeElement]).toEqual(["/everything", "", box()]);
  expect(cards()).toEqual(["Bike", "Roof quote", "Leak", "Shed"]);
  await type("x");
  await press("Clear the search");
  expect([at(tab), box().value, document.activeElement]).toEqual(["/everything", "", box()]);
  expect(searches()).toBe(1);
});

test("a moved result stays with its new place, unless it goes to Trash, and Undo brings it back", async () => {
  await show("/everything");
  await find();
  await moveTo("Roof quote", "Think");
  expect([cards(), wheres()]).toEqual([
    ["Shed", "Roof quote", "Leak"],
    ["In Archive", "In Think", "In Think"],
  ]);
  await press("Undo");
  expect([line(), wheres()[1]]).toEqual(["Moved back to Desk: Roof quote", "In Desk"]);
  await press("Choose: Roof quote");
  await press("Trash");
  expect([cards(), says()]).toEqual([["Shed", "Leak"], ["2 conversations, the best match first"]]);
  await press("Undo");
  expect(cards()).toEqual(["Shed", "Roof quote", "Leak"]);
  // Nothing of this snaps back once the app has fetched again what it fetches.
  await wait(10_000);
  await after(() => world.live.publish("/madeup-live/changes/home", '{"threads":["roof"]}'));
  await wait(10_000);
  expect([cards(), wheres()[1]]).toEqual([["Shed", "Roof quote", "Leak"], "In Desk"]);
  expect(searches()).toBe(1);
});

test("a change that core refuses leaves the result as it was", async () => {
  await show("/everything");
  await find();
  world.next.set(MODIFY, fail);
  await press("Move: Roof quote");
  const answer = later({ threads: [{ id: "roof", thread: roof, problem: "conflict" }] }, MODIFY);
  await press("Now");
  expect(wheres()[1]).toBe("In Now");
  await answer();
  expect([wheres()[1], alerts()]).toEqual([
    "In Desk",
    ["Something new came in, so this wasn’t moved: Roof quote"],
  ]);
});

test("several results can be chosen, flagged and labelled, and it is undone for each", async () => {
  await show("/everything");
  await find();
  await press("Choose: Roof quote");
  await press("Choose all");
  await press("Flag");
  expect(line()).toBe("Flagged 3");
  expect(screen.getAllByText("Flagged", { selector: ".spoken" })).toHaveLength(3);
  await press("Undo");
  expect(screen.queryAllByText("Flagged", { selector: ".spoken" })).toHaveLength(0);
  expect(cards()).toHaveLength(3);
  expect(searches()).toBe(1);
});

test("nothing but the user searches: no live update, focus, coming back or Undo", async () => {
  const tab = await show("/everything");
  await find();
  const before = startups();
  await after(() => world.live.publish("/madeup-live/changes/home", '{"threads":["roof"]}'));
  await wait(3_000);
  await after(tab.focus);
  await wait(3_000);
  await after(tab.comeBack);
  await wait(3_000);
  await moveTo("Leak", "Now");
  await press("Undo");
  await wait(60_000);
  // Sweep and the counts are still got.
  expect(startups()).toBeGreaterThanOrEqual(before + 3);
  expect([searches(), cards()]).toEqual([1, ["Shed", "Roof quote", "Leak"]]);
  await follow(/^Sweep/);
  expect(cards()).toEqual(["Bike"]);
  await press("Refresh");
  expect(searches()).toBe(1);
});

test("new mail doesn't come into the results, and the tab still counts it", async () => {
  await show("/everything");
  await find();
  const fresh = thread({ id: "fresh", subject: "Fresh", lastAt: day(31), seen: false });
  world.accounts = [account({ id: "home", threads: [fresh, bike], unseen: 2 })];
  await after(() => world.live.publish("/madeup-live/changes/home", '{"threads":["fresh"]}'));
  await wait(3_000);
  expect(screen.getByRole("link", { name: /^Sweep/ }).textContent).toContain("2 conversations");
  expect(cards()).toEqual(["Shed", "Roof quote", "Leak"]);
});

test("Refresh searches again, and so does Enter, with the old results there meanwhile", async () => {
  await show("/everything");
  await find();
  const answer = later(results(leak));
  await press("Refresh");
  expect(screen.getByRole("button", { name: "Refreshing…" })).toBeTruthy();
  expect(cards()).toHaveLength(3);
  await answer();
  expect(cards()).toEqual(["Leak"]);
  await enter();
  expect([cards(), searches()]).toEqual([["Shed", "Roof quote", "Leak"], 3]);
});

test("if Refresh fails, the old results stay, and it isn't tried again by itself", async () => {
  await show("/everything");
  await find();
  world.next.set(SEARCH, fail);
  await press("Refresh");
  await wait(60_000);
  expect(alerts()).toEqual(["Couldn’t refresh. These are the results as they were."]);
  expect([cards().length, searches()]).toEqual([3, 2]);
  world.next.set(SEARCH, limited());
  await press("Refresh");
  expect(alerts()).toEqual([
    expect.stringMatching(/^You’ve searched a lot this hour\. You can search again at \d+:00/),
  ]);
  expect(cards()).toHaveLength(3);
  await press("Refresh");
  expect(alerts()).toEqual([]);
});

test("a search that fails says so, and is tried again only if the user asks", async () => {
  world.next.set(SEARCH, () => {
    throw new TypeError("no network");
  });
  await show("/everything");
  await find();
  await wait(60_000);
  expect(alerts()).toEqual(["Couldn’t search.Try again"]);
  expect([says(), searches()]).toEqual([[""], 1]);
  await press("Try again");
  expect([alerts(), cards().length, searches()]).toEqual([[], 3, 2]);
});

test("after too many searches it says when there can be more, if core says so", async () => {
  world.next.set(SEARCH, limited());
  await show("/everything");
  await find();
  expect(alerts()).toEqual([
    expect.stringMatching(/^You’ve searched a lot this hour\. You can search again at \d+:00/),
  ]);
  world.next.set(SEARCH, limited(false));
  await press("Refresh");
  expect(alerts()).toEqual(["You’ve searched a lot this hour. Try again in a while."]);
});

/** A thread of these messages, the newest first. */
const reads = (one: Thread, ...messages: Message[]) =>
  world.reads.set(one.id, { thread: one, messages, more: false });
const of = (id: string, minute: number, more: Partial<Message> = {}) =>
  message({
    id,
    sortAt: `2026-12-29T00:${minute}:00Z`,
    content: { version: "1", body: { text: `This is ${id}` } },
    ...more,
  });
const open = () =>
  screen
    .getAllByRole("article")
    .map((one) => one.querySelector("h2 button")?.getAttribute("aria-expanded") === "true");

test("a result opens at the message that fits best, and Back is to the same results", async () => {
  const scrolled = vi.fn<(this: HTMLElement) => void>();
  vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function scroll(
    this: HTMLElement,
  ) {
    scrolled.call(this);
  });
  reads(roof, of("newest", 30), of("best", 20), of("other", 10));
  const best = result(roof, { messages: ["best", "other"] });
  world.finds.set("home", { results: [result(shed), best], searchedByMeaning: true });
  const tab = await show("/everything");
  await find();
  window.scrollTo(0, 70);
  await after(() => window.dispatchEvent(new Event("scroll")));
  await follow(/Roof quote/);
  expect(at(tab)).toBe("/threads/home/roof");
  expect(open()).toEqual([false, true, false]);
  expect(scrolled.mock.contexts.at(-1)?.textContent).toContain("This is best");
  expect(document.querySelector(".back")?.textContent).toBe("Search");
  await leave();
  expect([at(tab), searches(), window.scrollY]).toEqual([WHERE, 1, 70]);
  expect([cards(), box().value]).toEqual([["Shed", "Roof quote"], "roof"]);
  expect(document.activeElement?.textContent).toContain("Roof quote");
});

test("an unseen message opens too, a seen mark is made, and the result follows", async () => {
  const unseen = { ...roof, seen: false };
  world.elsewhere.set("home", [unseen, shed]);
  world.finds.set("home", {
    results: [result(unseen, { messages: ["best"] })],
    searchedByMeaning: true,
  });
  reads(unseen, of("newest", 30, { seen: false }), of("best", 20), of("other", 10));
  await show("/everything");
  await find();
  expect(screen.getByText("Unseen", { selector: ".spoken" })).toBeTruthy();
  await follow(/Roof quote/);
  expect(open()).toEqual([false, true, true]);
  expect(world.changes).toEqual([expect.objectContaining({ id: "roof", seen: true })]);
  await leave();
  expect(screen.queryByText("Unseen", { selector: ".spoken" })).toBeNull();
  expect(searches()).toBe(1);
});

test("a suspect message that fits best is still behind its warning, and stays unseen", async () => {
  world.finds.set("home", {
    results: [result(roof, { messages: ["best"] })],
    searchedByMeaning: true,
  });
  reads(roof, of("newest", 30), of("best", 20, { suspect: true, seen: false }));
  await show("/everything");
  await find();
  await follow(/Roof quote/);
  expect(open()).toEqual([true, false]);
  expect(screen.getByText("This may be spam or a forgery.")).toBeTruthy();
  expect(document.body.textContent).not.toContain("This is best");
  expect([world.changes, world.marks]).toEqual([[], []]);
  await press("Show it anyway");
  expect(document.body.textContent).toContain("This is best");
});

test("older messages come until the one that fits is there", async () => {
  world.most = 2;
  reads(roof, of("e", 50), of("d", 40), of("best", 30), of("b", 20), of("a", 10));
  world.finds.set("home", {
    results: [result(roof, { messages: ["best"] })],
    searchedByMeaning: true,
  });
  await show("/everything");
  await find();
  await follow(/Roof quote/);
  // The oldest is on top.
  expect(open()).toEqual([false, true, false, false]);
  expect(screen.getByRole("button", { name: "Show older messages" })).toBeTruthy();
});

test.each([
  ["isn't there", false, 5],
  ["can't be got", true, 2],
])("if that message %s, the thread opens as any other does", async (_name, fails, number) => {
  world.most = 2;
  reads(roof, of("e", 50), of("d", 40), of("c", 30), of("b", 20), of("a", 10));
  world.finds.set("home", {
    results: [result(roof, { messages: ["gone"] })],
    searchedByMeaning: true,
  });
  await show("/everything");
  await find();
  if (fails) {
    const path = "/v1/accounts/home/threads/roof";
    const first = world.reads.get("roof");
    world.next.set(path, () => {
      world.next.set(path, fail);
      const messages = first?.messages.slice(0, 2);
      return Response.json({ ...first, messages, more: true, next: "x" });
    });
  }
  await follow(/Roof quote/);
  expect(open()).toEqual(Array.from({ length: number }, (_one, nth) => nth === number - 1));
});

test("a move from the open thread goes back to the results, which have it", async () => {
  await show("/everything");
  await find();
  await follow(/Roof quote/);
  await press("Now");
  expect([title(), cards(), wheres()[1], searches()]).toEqual([
    "Search",
    ["Shed", "Roof quote", "Leak"],
    "In Now",
    1,
  ]);
  await follow(/Roof quote/);
  await press("Trash");
  expect([cards(), line()]).toEqual([["Shed", "Leak"], "Moved to Trash: Roof quote"]);
});

/** All that the app gives the history of a tab from now on, as the browser keeps what the app can't get at again. */
function everyState({ history }: Tab): () => string {
  const spies = [vi.spyOn(history, "pushState"), vi.spyOn(history, "replaceState")];
  return () => JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
}

test("what was searched for is in no address, and its history has only an ID", async () => {
  const tab = await show("/everything");
  const states = everyState(tab);
  await find("secret words");
  await follow(/Roof quote/);
  await leave();
  expect(tab.location.href).toBe(ORIGIN + WHERE);
  const addresses = world.calls.map(({ address }) => address).join(" ");
  expect(addresses + phone.all() + states()).not.toContain("secret");
  expect(tab.sessionStorage.all()).toContain("secret words");
});

test("a reload of the results searches again, and Back and Forward don't", async () => {
  const tab = await show("/everything");
  await find();
  await find("leak");
  expect(searches()).toBe(2);
  await after(tab.history.back);
  expect([box().value, searches()]).toEqual(["roof", 2]);
  await after(tab.history.back);
  expect([title(), box().value]).toEqual(["Everything", ""]);
  cleanup();
  expect(tab.history.state).toBeNull();
  await show("", tab);
  await find("shed");
  cleanup();
  await show("", tab);
  expect([at(tab), box().value, cards().length, searches()]).toEqual([WHERE, "shed", 3, 4]);
});

test("a reload of a thread from the results opens at the same message, and Back searches", async () => {
  reads(roof, of("newest", 30), of("best", 20));
  world.finds.set("home", {
    results: [result(roof, { messages: ["best"] })],
    searchedByMeaning: true,
  });
  const tab = await show("/everything");
  await find();
  await follow(/Roof quote/);
  cleanup();
  await show("", tab);
  expect([open(), searches()]).toEqual([[true, false], 1]);
  await leave();
  expect([cards(), box().value, searches()]).toEqual([["Roof quote"], "roof", 2]);
});

test("the address by itself, or with something else in the history, is that of Everything", async () => {
  const tab = phone.openTab(ORIGIN + WHERE);
  tab.history.replaceState({ search: "roof" }, "");
  await show("", tab);
  expect([title(), at(tab), searches()]).toEqual(["Everything", "/everything", 0]);
  expect(tab.history.state).toBeNull();
});

test("nothing of a search is left after logging out, for the next one here", async () => {
  const tab = await show("/everything");
  const states = everyState(tab);
  await find("secret words");
  await follow(/Roof quote/);
  await press("Menu");
  await press("Log out");
  expect([at(tab), tab.history.state]).toEqual(["/", null]);
  expect(states() + tab.sessionStorage.all() + phone.all()).not.toContain("secret");
  expect(document.body.textContent).not.toMatch(/secret|Roof/);
  // Back, while nobody is logged in, and once somebody else is.
  await after(tab.history.back);
  expect([at(tab), tab.history.state]).toEqual(["/", null]);
  cleanup();
  phone.openTab().localStorage.setItem(SAVED, world.give());
  const other = await show("/everything");
  await find("more words");
  const kept: unknown = other.history.state;
  await press("Menu");
  await press("Log out");
  cleanup();
  tab.localStorage.setItem(SAVED, world.give());
  other.goTo(ORIGIN + WHERE);
  other.history.replaceState(kept, "");
  const before = searches();
  await show("", other);
  expect([title(), box().value, searches()]).toEqual(["Everything", "", before]);
});

test("a search works in a tab that can't keep its text, and only a reload loses it", async () => {
  const tab = await show("/everything");
  vi.spyOn(tab.sessionStorage, "setItem").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  await find();
  await follow(/Roof quote/);
  await leave();
  expect([at(tab), box().value, cards().length, searches()]).toEqual([WHERE, "roof", 3, 1]);
  cleanup();
  await show("", tab);
  expect([title(), box().value, searches()]).toEqual(["Everything", "", 1]);
});

test("the results start from their top, and keep their spot only for a thread", async () => {
  await show("/everything");
  await find();
  window.scrollTo(0, 90);
  await after(() => window.dispatchEvent(new Event("scroll")));
  await find("leak");
  expect(window.scrollY).toBe(0);
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
});

test("each account is searched, and one that fails hides nothing of the other", async () => {
  const roster = thread({ id: "roster", subject: "Roster", place: "now" });
  world.accounts = [...world.accounts, account({ id: "club", name: "Club" })];
  world.finds.set("club", results(roster));
  world.next.set(SEARCH, fail);
  await show("/everything");
  await find();
  expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual([
    "Home",
    "Club",
  ]);
  expect([alerts(), cards()]).toEqual([["Couldn’t search.Try again"], ["Roster"]]);
  await press("Try again");
  // Only the one that failed.
  expect(world.searched.map(([id]) => id)).toEqual(["home", "club", "home"]);
  expect(cards()).toEqual(["Shed", "Roof quote", "Leak", "Roster"]);
});

test("the page of the rules goes back to the results without a search", async () => {
  await show("/everything");
  await find();
  await press("Menu");
  await follow("Rules");
  await press("Refresh");
  await follow("Search");
  expect([title(), cards().length, searches()]).toEqual(["Search", 3, 1]);
});

test("a login that has ended shows the page to log in, and keeps nothing", async () => {
  const tab = await show("/everything");
  world.next.set("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  world.next.set(SEARCH, () => new Response(null, { status: 401 }));
  await find("secret words");
  expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
  expect([at(tab), tab.history.state]).toEqual(["/", null]);
  expect(tab.sessionStorage.getItem("jmail.searches")).toBeNull();
});
