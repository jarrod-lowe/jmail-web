import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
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

/** The filters of a search, through the real screens. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const SEARCH = "/v1/accounts/home/search";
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
const bike = thread({ id: "bike", subject: "Bike", lastAt: day(30), unread: true });
const roof = thread({ id: "roof", subject: "Roof quote", lastAt: day(29), place: "desk" });
const shed = thread({
  id: "shed",
  subject: "Shed",
  lastAt: day(11),
  place: "archive",
  unread: true,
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
const at = (tab: Tab) => new URL(tab.location.href).pathname;
const searches = () => world.searched.length;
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

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const filters = () =>
  within(screen.getByRole("group", { name: "Filters" }))
    .getAllByRole("button")
    .map((one) => one.textContent);
const last = () => world.filtered.at(-1);
const dialog = () => screen.queryByRole("dialog");
const tick = (name: string | RegExp, role = "checkbox") =>
  after(() => fireEvent.click(screen.getByRole(role, { name })));
const ticks = (role = "checkbox") =>
  screen
    .getAllByRole(role)
    .map((one) => [one.parentElement?.textContent, one instanceof HTMLInputElement && one.checked]);
const close = () => press("Close");
const fill = (label: string, value: string) =>
  after(() => fireEvent.change(screen.getByLabelText(label), { target: { value } }));
/** Chooses in a dialog, and closes it. */
async function choose(opener: string | RegExp, ...names: (string | RegExp)[]): Promise<void> {
  await press(opener);
  for (const name of names) {
    await tick(name);
  }
  await close();
}
const hemi = { kind: "email", value: "hemi@example.com", name: "Hemi Walker" };
const aroha = { kind: "email", value: "aroha@example.com", name: "Aroha Lane" };
const UNSET = ["From", "When: Any time", "Place: Any place", "Label", "Unread", "Flagged"];

test("the filters are there only with results, and say what they are", async () => {
  await show("/everything");
  expect(screen.queryByRole("group", { name: "Filters" })).toBeNull();
  await find();
  expect(filters()).toEqual(UNSET);
  expect(button("Unread").getAttribute("aria-pressed")).toBe("false");
  expect(button("When: Any time").getAttribute("aria-haspopup")).toBe("dialog");
  expect(last()).toBeUndefined();
});

test("Unread and Flagged search at once, and keep the focus and the other filters", async () => {
  await show("/everything");
  await find();
  await press("Unread");
  expect([searches(), last()]).toEqual([2, { unread: true }]);
  expect(document.activeElement).toBe(button("Unread"));
  expect(button("Unread").getAttribute("aria-pressed")).toBe("true");
  await press("Flagged");
  expect([searches(), last()]).toEqual([3, { unread: true, flagged: true }]);
  await press("Unread");
  expect([searches(), last()]).toEqual([4, { flagged: true }]);
});

test("filters stay while the user searches for other words, and the cross clears them", async () => {
  const tab = await show("/everything");
  await find();
  await press("Unread");
  await find("leak");
  expect([world.searched.at(-1), last()]).toEqual([["home", "leak"], { unread: true }]);
  await press("Clear the search");
  expect([at(tab), box().value, document.activeElement]).toEqual(["/everything", "", box()]);
  await find();
  expect([filters(), last()]).toEqual([UNSET, undefined]);
});

test("words in the box that weren't searched for yet go with a filter", async () => {
  await show("/everything");
  await find();
  await type("leak");
  await press("Flagged");
  expect([world.searched.at(-1), last()]).toEqual([["home", "leak"], { flagged: true }]);
});

test("a dialog searches once when it closes, and not if nothing changed", async () => {
  await show("/everything");
  await find();
  await press("Place: Any place");
  expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Sweep" }));
  await tick("Desk");
  await tick("Archive");
  expect(searches()).toBe(1);
  await close();
  expect(dialog()).toBeNull();
  expect([searches(), last()]).toEqual([2, { places: ["desk", "archive"] }]);
  const own = button("Place: Desk or Archive");
  expect(document.activeElement).toBe(own);
  await choose("Place: Desk or Archive", "Desk", "Desk");
  expect([searches(), document.activeElement]).toEqual([2, own]);
  await press("Place: Desk or Archive");
  await tick("Trash");
  // As the browser says Escape.
  await after(() => dialog()?.dispatchEvent(new Event("cancel", { cancelable: true })));
  expect([searches(), filters()[2]]).toEqual([3, "Place: 3 places"]);
  await press("Place: 3 places");
  await press("Clear");
  expect(ticks().filter(([, isOn]) => isOn)).toEqual([]);
  // Around it.
  await after(() => fireEvent.click(dialog() ?? document.body));
  expect([searches(), last()]).toEqual([4, undefined]);
});

test("all places can be chosen, Trash and Spam too, and results there show", async () => {
  const binned = thread({ id: "binned", subject: "Binned", place: "trash" });
  world.finds.set("home", results(binned, roof));
  await show("/everything");
  await find();
  expect(cards()).toEqual(["Roof quote"]);
  await press("Place: Any place");
  expect(ticks().map(([name]) => name)).toEqual([
    "Sweep",
    "Now",
    "Listen",
    "Desk",
    "Think",
    "Coming back",
    "Archive",
    "Trash",
    "Spam",
  ]);
  await tick("Trash");
  await close();
  expect([cards(), wheres()]).toEqual([
    ["Binned", "Roof quote"],
    ["In Trash", "In Desk"],
  ]);
  await moveTo("Roof quote", "Think");
  expect(wheres()).toEqual(["In Trash", "In Think"]);
  await press("Choose: Roof quote");
  await press("Trash");
  expect(wheres()).toEqual(["In Trash", "In Trash"]);
  expect(searches()).toBe(2);
});

test("a result that stops fitting a filter stays until the next search", async () => {
  world.finds.set("home", results(shed));
  await show("/everything");
  await find();
  await press("Unread");
  await follow(/Shed/);
  await leave();
  expect([cards(), screen.queryByText("New"), searches()]).toEqual([["Shed"], null, 2]);
});

test("From has the people in the results to tick, and takes a whole address", async () => {
  world.finds.set(
    "home",
    results({ ...roof, people: [hemi] }, { ...shed, people: [aroha, hemi] }, leak),
  );
  await show("/everything");
  await find();
  await press("From");
  expect(ticks().slice(0, 2)).toEqual([
    ["Hemi Walker hemi@example.com", false],
    ["Aroha Lane aroha@example.com", false],
  ]);
  await fill("A whole email address", "moana");
  await press("Add");
  expect(alerts()).toEqual(["Type a whole address, such as name@example.com."]);
  await fill("A whole email address", " Moana@Example.com");
  await press("Add");
  expect([alerts(), ticks()[0]]).toEqual([[""], ["moana@example.com", true]]);
  await tick(/^Hemi/);
  expect(searches()).toBe(1);
  world.finds.set("home", results({ ...roof, people: [hemi] }));
  await close();
  expect([searches(), last()]).toEqual([
    2,
    {
      from: [
        { kind: "email", value: "moana@example.com" },
        { kind: "email", value: "hemi@example.com" },
      ],
    },
  ]);
  expect(filters()[0]).toBe("From: 2 people");
  await press("From: 2 people");
  expect(ticks()).toEqual([
    ["moana@example.com", true],
    ["Hemi Walker hemi@example.com", true],
  ]);
  await tick("moana@example.com");
  await close();
  expect(filters()[0]).toBe("From: Hemi Walker");
});

test("no more than ten senders can be chosen", async () => {
  const many = Array.from({ length: 11 }, (_none, nth) => ({
    kind: "email",
    value: `p${nth}@example.com`,
  }));
  world.finds.set("home", results({ ...roof, people: many }));
  await show("/everything");
  await find();
  await press("From");
  for (const { value } of many) {
    await tick(value);
  }
  expect(ticks().filter(([, isOn]) => isOn)).toHaveLength(10);
  expect(alerts()).toEqual(["You can choose up to 10."]);
});

test("with a sender, no words are needed, and its newest mail is listed", async () => {
  world.finds.set("home", results({ ...roof, people: [hemi] }, shed));
  const tab = await show("/everything");
  await find();
  await choose("From", /^Hemi/);
  const listed = [roof, shed].map((one) => result(one, { foundBy: [] }));
  world.finds.set("home", { results: listed, searchedByMeaning: false });
  await find("");
  expect([at(tab), world.searched.at(-1), last()]).toEqual([
    WHERE,
    ["home", undefined],
    { from: [{ kind: "email", value: "hemi@example.com" }] },
  ]);
  expect(says()).toEqual(["2 conversations, the newest first"]);
  expect(wheres()).toEqual(["In Desk", "In Archive"]);
  // Without the sender there is nothing left to search for.
  await press("From: Hemi Walker");
  await press("Clear");
  await close();
  expect([at(tab), searches(), alerts()]).toEqual(["/everything", 3, []]);
  expect(document.activeElement).toBe(box());
});

test("without words or a sender nothing is searched", async () => {
  const tab = await show("/everything");
  await find();
  await find("");
  expect([at(tab), searches(), cards().length]).toEqual([WHERE, 1, 3]);
  await press("Unread");
  expect([at(tab), searches()]).toEqual(["/everything", 1]);
});

test("the time is counted back again when Refresh searches", async () => {
  await show("/everything");
  await find();
  await press("When: Any time");
  expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Any time" }));
  await tick("Last 7 days", "radio");
  await close();
  const first = new Date(Date.now() - 7 * 86_400_000).toISOString();
  expect(last()).toEqual({ since: first });
  expect(filters()[1]).toBe("When: Last 7 days");
  await wait(3_600_000);
  await press("Refresh");
  expect(last()).toEqual({ since: new Date(Date.now() - 7 * 86_400_000).toISOString() });
  expect(searches()).toBe(3);
});

test("days can be chosen, and a last day before the first isn't searched", async () => {
  await show("/everything");
  await find();
  await press("When: Any time");
  await tick("Choose dates", "radio");
  await close();
  expect(searches()).toBe(1);
  await press("When: Any time");
  await tick("Choose dates", "radio");
  await fill("From", "2026-12-24");
  await fill("To", "2026-12-01");
  expect(alerts()).toEqual(["The last day is before the first."]);
  await close();
  expect([searches(), filters()[1]]).toEqual([1, "When: Any time"]);
  await press("When: Any time");
  await tick("Choose dates", "radio");
  await fill("To", "2026-12-24");
  await close();
  expect(last()).toEqual({ before: new Date(2026, 11, 25).toISOString() });
  await press(/^When: Until/);
  expect(screen.getByLabelText<HTMLInputElement>("To").value).toBe("2026-12-24");
});

const two = () => {
  world.accounts = [account({ id: "home", name: "Home" }), account({ id: "work", name: "Work" })];
  world.labels.set("home", [
    { id: "lb_a", name: "Bach" },
    { id: "lb_b", name: "House" },
  ]);
  world.labels.set("work", [{ id: "lb_w", name: "Team" }]);
  world.finds.set("work", results(leak));
};
const sections = () => screen.queryAllByRole("heading", { level: 2 }).map((one) => one.textContent);

test("only the account of a label is searched, and only its labels go together", async () => {
  two();
  await show("/everything");
  await find();
  expect([searches(), sections()]).toEqual([2, ["Home", "Work"]]);
  await press("Label");
  await tick("Bach");
  const team = screen.getByRole("group", { name: "Labels of Work" });
  expect(team instanceof HTMLFieldSetElement && team.disabled).toBe(true);
  await tick("House");
  await close();
  expect(world.searched.slice(2)).toEqual([["home", "roof"]]);
  expect(last()).toEqual({ labels: ["lb_a", "lb_b"] });
  expect([filters()[3], sections(), cards()]).toEqual([
    "Label: Bach and House",
    [],
    ["Shed", "Roof quote", "Leak"],
  ]);
  await press("Refresh");
  expect(world.searched.slice(3)).toEqual([["home", "roof"]]);
});

test("a label that core doesn't have any more is left out, with a line that says so", async () => {
  two();
  await show("/everything");
  await find();
  world.labels.set("home", [{ id: "lb_b", name: "House" }]);
  world.next.set(SEARCH, () => Response.json({ error: { kind: "notFound" } }, { status: 404 }));
  await choose("Label", "Bach");
  // The first was refused. Nothing keeps the other account out any more.
  expect(world.searched.slice(2)).toEqual([
    ["home", "roof"],
    ["home", "roof"],
    ["work", "roof"],
  ]);
  expect(last()).toBeUndefined();
  expect([filters()[3], sections(), cards().length]).toEqual(["Label", ["Home", "Work"], 4]);
  expect(document.querySelector(".left-out")?.textContent).toBe(
    "A label that you chose isn’t there any more, so a search leaves it out.",
  );
  await press("Unread");
  expect(world.searched).toHaveLength(7);
  expect(document.querySelector(".left-out")?.textContent).toBe("");
});

test("a 404 with the label still there is a failure, and isn't asked again by itself", async () => {
  two();
  await show("/everything");
  await find();
  world.next.set(SEARCH, () => Response.json({}, { status: 404 }));
  await choose("Label", "Bach");
  expect([searches(), alerts()]).toEqual([3, ["Couldn’t search.Try again"]]);
});

test("if nothing fits, the filters can be cleared", async () => {
  const tab = await show("/everything");
  await find();
  expect(screen.queryByRole("button", { name: "Clear the filters" })).toBeNull();
  world.finds.set("home", results());
  await press("Unread");
  expect(says()).toEqual(["No email matches this."]);
  await press("Clear the filters");
  expect([searches(), last(), filters(), box().value]).toEqual([3, undefined, UNSET, "roof"]);
  expect(screen.queryByRole("button", { name: "Clear the filters" })).toBeNull();
  world.finds.set("home", results({ ...roof, people: [hemi] }));
  await press("Refresh");
  await choose("From", /^Hemi/);
  world.finds.set("home", results());
  await find("");
  await press("Clear the filters");
  expect([at(tab), document.activeElement]).toEqual(["/everything", box()]);
});

const missing = () =>
  [...document.querySelectorAll(".missing > p:not([role])")].map((one) => one.textContent);

test("the user can search further back, from where the search stopped", async () => {
  const first = "2026-12-15T12:00:00Z";
  const second = "2026-11-15T12:00:00Z";
  world.finds.set("home", { ...results(roof, shed), completeBackTo: first });
  await show("/everything");
  await find();
  await press("Unread");
  expect(missing()[0]).toMatch(/^Before 15 December 2026|^Before December 1[56], 2026/);
  await wait(60_000);
  expect(searches()).toBe(2);
  const answer = later({ ...results(shed, leak), completeBackTo: second });
  await press("Search further back");
  await press("Searching further back…");
  expect([searches(), last()]).toEqual([3, { unread: true, before: first }]);
  await answer();
  expect(cards()).toEqual(["Roof quote", "Shed", "Leak"]);
  expect(says()).toEqual(["3 conversations"]);
  expect(document.activeElement?.textContent).toContain("Leak");
  world.next.set(SEARCH, fail);
  await press("Search further back");
  expect(alerts()).toEqual(["Couldn’t search further back.Try again"]);
  expect(cards()).toHaveLength(3);
  world.finds.set("home", results());
  await press("Try again");
  expect([searches(), last()]).toEqual([5, { unread: true, before: second }]);
  expect([cards().length, missing(), alerts()]).toEqual([3, [], []]);
  expect(document.activeElement?.textContent).toContain("Leak");
  // A new search starts from the front.
  world.finds.set("home", results(roof));
  await press("Refresh");
  expect([cards(), last()]).toEqual([["Roof quote"], { unread: true }]);
});

test("what comes from further back for an older search is dropped, and a limit says when", async () => {
  world.finds.set("home", { ...results(roof), completeBackTo: day(15) });
  await show("/everything");
  await find();
  const answer = later(results(leak));
  await press("Search further back");
  await press("Refresh");
  await answer();
  expect(cards()).toEqual(["Roof quote"]);
  world.next.set(SEARCH, limited(false));
  await press("Search further back");
  expect(alerts()).toEqual(["You’ve searched a lot this hour. Try again in a while."]);
  expect(button("Search further back")).toBeTruthy();
});

test("if core left some out, a line says so", async () => {
  world.finds.set("home", { ...results(roof), incomplete: true });
  await show("/everything");
  await find();
  expect(missing()).toEqual([
    "Some email that matches may be missing. More filters or a shorter time may help.",
  ]);
  expect(screen.queryByRole("button", { name: "Search further back" })).toBeNull();
});

test("Back and Forward go between filters without a search, and a reload brings them back", async () => {
  world.finds.set("home", results({ ...roof, people: [hemi] }));
  const tab = await show("/everything");
  const states = [vi.spyOn(tab.history, "pushState"), vi.spyOn(tab.history, "replaceState")];
  await find();
  await choose("From", /^Hemi/);
  await press("Unread");
  expect(searches()).toBe(3);
  await after(tab.history.back);
  expect([filters()[0], button("Unread").getAttribute("aria-pressed")]).toEqual([
    "From: Hemi Walker",
    "false",
  ]);
  await after(tab.history.back);
  expect([filters(), searches()]).toEqual([UNSET, 3]);
  await choose("From", /^Hemi/);
  expect(searches()).toBe(4);
  cleanup();
  await show("", tab);
  expect([at(tab), filters()[0], searches(), last()]).toEqual([
    WHERE,
    "From: Hemi Walker",
    5,
    { from: [{ kind: "email", value: "hemi@example.com" }] },
  ]);
  const kept = () => tab.sessionStorage.all();
  const told = () => JSON.stringify(states.flatMap(({ mock }) => mock.calls)) + tab.location.href;
  expect(kept()).toContain("hemi@example.com");
  await press("Menu");
  await press("Log out");
  expect(kept() + told() + phone.all()).not.toMatch(/hemi/i);
});
