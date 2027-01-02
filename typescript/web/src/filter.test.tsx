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
/** The row is closed at first. Most tests are about what is in it. */
async function show(path: string, tab?: Tab): Promise<Tab> {
  const shown = await start(path, tab);
  await press(/^Filters/);
  return shown;
}
async function start(path = "/", tab = phone.openTab(ORIGIN + path)): Promise<Tab> {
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
const done = () => press("Done");
/** The three ways to close a dialog and change nothing. */
const LEAVES: [string, () => Promise<void>][] = [
  ["the cross", () => press("Close")],
  // As the browser says it.
  ["Escape", () => after(() => dialog()?.dispatchEvent(new Event("cancel", { cancelable: true })))],
  ["a press around it", () => after(() => fireEvent.click(dialog() ?? document.body))],
];
const fill = (label: string, value: string) =>
  after(() => fireEvent.change(screen.getByLabelText(label), { target: { value } }));
/** Chooses in a dialog, and uses that. */
async function choose(opener: string | RegExp, ...names: (string | RegExp)[]): Promise<void> {
  await press(opener);
  for (const name of names) {
    await tick(name);
  }
  await done();
}
const hemi = { kind: "email", value: "hemi@example.com", name: "Hemi Walker" };
const aroha = { kind: "email", value: "aroha@example.com", name: "Aroha Lane" };
const UNSET = ["From", "When: Any time", "Place: Any place", "Label", "Unseen", "Flagged"];

const row = () => screen.queryByRole("group", { name: "Filters" });
const expanded = (name = "Filters") => button(name).getAttribute("aria-expanded");
const WANTS = "Type some words, or choose who it’s from.";

test("the filters are behind a button in the box, and say what they are", async () => {
  await start("/everything");
  expect([row(), expanded()]).toEqual([null, "false"]);
  await press("Filters");
  expect([filters(), expanded()]).toEqual([UNSET, "true"]);
  expect(button("Filters").getAttribute("aria-controls")).toBe(row()?.id);
  expect(button("Unseen").getAttribute("aria-pressed")).toBe("false");
  expect(button("When: Any time").getAttribute("aria-haspopup")).toBe("dialog");
  // The envelope and the star are only to look at.
  for (const name of ["Unseen", "Flagged"]) {
    expect(button(name).firstElementChild?.tagName).toBe("svg");
  }
  await press("Filters");
  expect([row(), searches()]).toEqual([null, 0]);
  await find();
  expect([row(), expanded(), last()]).toEqual([null, "false", undefined]);
});

test("the row stays as the user left it until a reload, and after a log out it is closed", async () => {
  const tab = await show("/everything");
  await find();
  expect(filters()).toEqual(UNSET);
  await follow(/Roof quote/);
  await leave();
  expect(filters()).toEqual(UNSET);
  await after(tab.history.back);
  await follow(/^Archive/);
  expect(filters()).toEqual(UNSET);
  await press("Filters");
  await find();
  expect(row()).toBeNull();
  await press("Filters");
  cleanup();
  await start("", tab);
  expect(row()).toBeNull();
  expect(tab.sessionStorage.all() + phone.all()).not.toMatch(/open/i);
});

test("while the row is closed, the button says how many kinds are set", async () => {
  await show("/everything");
  await choose("Place: Any place", "Desk", "Archive");
  await press("Flagged");
  expect(button("Filters").textContent).toBe("Filters");
  await press("Filters");
  expect([expanded("Filters, 2 set"), button("Filters, 2 set").textContent]).toEqual([
    "false",
    "Filters2",
  ]);
  await find();
  expect(last()).toEqual({ places: ["desk", "archive"], flagged: true });
  expect(button("Filters, 2 set")).toBeTruthy();
});

test("what is chosen before a search is kept for it, on any list and after a thread", async () => {
  const tab = await show("/everything");
  const states = [vi.spyOn(tab.history, "pushState"), vi.spyOn(tab.history, "replaceState")];
  await press("Unseen");
  expect(document.activeElement).toBe(button("Unseen"));
  await choose("Place: Any place", "Trash");
  expect([searches(), at(tab)]).toEqual([0, "/everything"]);
  await follow(/^Archive/);
  await follow(/Shed/);
  await leave();
  expect(filters().slice(2)).toEqual(["Place: Trash", "Label", "Unseen", "Flagged"]);
  expect(button("Unseen").getAttribute("aria-pressed")).toBe("true");
  const told = JSON.stringify(states.flatMap(({ mock }) => mock.calls)) + tab.location.href;
  expect(told + tab.sessionStorage.all()).not.toMatch(/trash|unseen":/);
  await find();
  expect([searches(), last()]).toEqual([1, { places: ["trash"], unseen: true }]);
  // The search has them now, and the lists start with none.
  await follow(/^Everything/);
  expect(filters()).toEqual(UNSET);
});

test("with words in the box, or a sender, a filter searches at once from a list too", async () => {
  world.elsewhere.set("home", [{ ...roof, people: [hemi] }]);
  const tab = await show("/everything");
  await type("leak");
  await press("Unseen");
  expect([at(tab), world.searched, last()]).toEqual([WHERE, [["home", "leak"]], { unseen: true }]);
  await press("Clear the search");
  await press("Flagged");
  expect(searches()).toBe(1);
  // Those in the list that shows.
  await choose("From", /^Hemi/);
  expect([at(tab), searches(), last()]).toEqual([
    WHERE,
    2,
    { from: [{ kind: "email", value: "hemi@example.com" }], flagged: true },
  ]);
});

test("Enter with filters alone says what else is needed, until the user changes something", async () => {
  await show("/everything");
  await enter();
  expect(alerts()).toEqual([]);
  await press("Unseen");
  await enter();
  expect([alerts(), searches(), document.activeElement]).toEqual([[WANTS], 0, box()]);
  await type("r");
  expect(alerts()).toEqual([]);
  await find("  ");
  expect(alerts()).toEqual([WANTS]);
  await press("Flagged");
  expect(alerts()).toEqual([]);
  await press("Search for this");
  expect([alerts(), document.activeElement]).toEqual([[WANTS], box()]);
  await press("Clear the search");
  expect([alerts(), filters(), searches()]).toEqual([[], UNSET, 0]);
  expect(screen.queryByRole("button", { name: "Clear the search" })).toBeNull();
});

test("the magnifying glass searches, and with nothing to search for it goes to the box", async () => {
  await start("/everything");
  await press("Search for this");
  expect([searches(), document.activeElement]).toEqual([0, box()]);
  expect(button("Search for this").getAttribute("type")).toBe("submit");
  await type("roof");
  await press("Search for this");
  expect(world.searched).toEqual([["home", "roof"]]);
});

test("Unseen and Flagged search at once, and keep the focus and the other filters", async () => {
  await show("/everything");
  await find();
  await press("Unseen");
  expect([searches(), last()]).toEqual([2, { unseen: true }]);
  expect(document.activeElement).toBe(button("Unseen"));
  expect(button("Unseen").getAttribute("aria-pressed")).toBe("true");
  await press("Flagged");
  expect([searches(), last()]).toEqual([3, { unseen: true, flagged: true }]);
  await press("Unseen");
  expect([searches(), last()]).toEqual([4, { flagged: true }]);
});

test("filters stay while the user searches for other words, and the cross clears them", async () => {
  const tab = await show("/everything");
  await find();
  await press("Unseen");
  await find("leak");
  expect([world.searched.at(-1), last()]).toEqual([["home", "leak"], { unseen: true }]);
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

test("Done uses what was chosen, and searches once, and not if nothing changed", async () => {
  await show("/everything");
  await find();
  await press("Place: Any place");
  expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Sweep" }));
  await tick("Desk");
  await tick("Archive");
  expect(searches()).toBe(1);
  await done();
  expect(dialog()).toBeNull();
  expect([searches(), last()]).toEqual([2, { places: ["desk", "archive"] }]);
  const own = button("Place: Desk or Archive");
  expect(document.activeElement).toBe(own);
  await choose("Place: Desk or Archive", "Desk", "Desk");
  expect([searches(), document.activeElement]).toEqual([2, own]);
  await press("Place: Desk or Archive");
  await press("Clear");
  expect(ticks().filter(([, isOn]) => isOn)).toEqual([]);
  expect([searches(), dialog() === null]).toEqual([2, false]);
  await done();
  expect([searches(), last()]).toEqual([3, undefined]);
});

test.each(LEAVES)("%s closes each dialog and changes nothing", async (_name, goAway) => {
  world.labels.set("home", [{ id: "lb_a", name: "Bach" }]);
  world.finds.set("home", results({ ...roof, people: [hemi] }));
  await show("/everything");
  await find();
  const changes: [string, string, string?][] = [
    ["From", "Hemi Walker hemi@example.com"],
    ["When: Any time", "Last 7 days", "radio"],
    ["Place: Any place", "Desk"],
    ["Label", "Bach"],
  ];
  for (const [opener, name, role] of changes) {
    await press(opener);
    await tick(name, role);
    await goAway();
    expect([dialog(), searches(), filters()]).toEqual([null, 1, UNSET]);
    expect(document.activeElement).toBe(button(opener));
    // It isn't kept for the next time either.
    await press(opener);
    const isOn = screen.getByRole<HTMLInputElement>(role ?? "checkbox", { name }).checked;
    expect(isOn).toBe(false);
    await goAway();
  }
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
  const icons = screen
    .getAllByRole("checkbox")
    .map((one) => one.parentElement?.querySelector("svg")?.innerHTML);
  expect([icons.includes(undefined), new Set(icons).size]).toEqual([false, 9]);
  await tick("Trash");
  await done();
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
  await press("Unseen");
  await follow(/Shed/);
  await leave();
  expect([cards(), document.querySelector(".envelope"), searches()]).toEqual([["Shed"], null, 2]);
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
  await done();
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
  await done();
  expect(filters()[0]).toBe("From: Hemi Walker");
});

test("Done adds the address that was typed, if it is a whole one", async () => {
  await show("/everything");
  await find();
  await press("From");
  const field = screen.getByLabelText("A whole email address");
  await fill("A whole email address", "moana");
  await done();
  expect([alerts(), searches(), document.activeElement]).toEqual([
    ["Type a whole address, such as name@example.com."],
    1,
    field,
  ]);
  await fill("A whole email address", "moana@example.com");
  expect(alerts()).toEqual([""]);
  await done();
  expect([dialog(), searches(), last()]).toEqual([
    null,
    2,
    { from: [{ kind: "email", value: "moana@example.com" }] },
  ]);
  expect(document.activeElement).toBe(button("From: moana@example.com"));
  // One that is there already is no change. Clear takes out what was typed too.
  await press("From: moana@example.com");
  await fill("A whole email address", "moana@example.com");
  await done();
  expect([dialog(), searches()]).toEqual([null, 2]);
  await press("From: moana@example.com");
  await fill("A whole email address", "hemi");
  await press("Clear");
  await done();
  expect([dialog(), searches(), last()]).toEqual([null, 3, undefined]);
});

test("Enter in the field for an address adds it, and the dialog stays", async () => {
  await show("/everything");
  await press("From");
  await fill("A whole email address", "moana@example.com");
  const field = screen.getByLabelText<HTMLInputElement>("A whole email address");
  await after(() => fireEvent.submit(field.form ?? field));
  expect([ticks()[0], field.value]).toEqual([["moana@example.com", true], ""]);
  await done();
  expect([searches(), filters()[0]]).toEqual([1, "From: moana@example.com"]);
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
  // Nor by typing one.
  await fill("A whole email address", "moana@example.com");
  await done();
  expect([alerts(), searches()]).toEqual([["You can choose up to 10."], 1]);
  await tick("p0@example.com");
  await done();
  expect([dialog(), searches(), filters()[0]]).toEqual([null, 2, "From: 10 people"]);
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
  // Without the sender there is nothing left to search for. What there is stays.
  await press("From: Hemi Walker");
  await press("Clear");
  await done();
  expect([at(tab), searches(), alerts(), filters()]).toEqual([WHERE, 3, [], UNSET]);
  expect([cards().length, document.activeElement]).toEqual([2, button("From")]);
});

test("on the results, filters without words or a sender wait for those", async () => {
  const tab = await show("/everything");
  await find();
  await find("");
  expect([at(tab), searches(), cards().length]).toEqual([WHERE, 1, 3]);
  await press("Unseen");
  expect([at(tab), searches(), cards().length]).toEqual([WHERE, 1, 3]);
  expect(button("Unseen").getAttribute("aria-pressed")).toBe("true");
  await enter();
  expect(alerts()).toEqual([WANTS]);
  // Back to what shows, which is searched anew with its own filters.
  await type("roof");
  await press("Unseen");
  expect([searches(), last(), filters()]).toEqual([2, undefined, UNSET]);
  await type("");
  await press("Unseen");
  await find("leak");
  expect([world.searched.at(-1), last()]).toEqual([["home", "leak"], { unseen: true }]);
});

test("the time is counted back again when Refresh searches", async () => {
  await show("/everything");
  await find();
  await press("When: Any time");
  expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Any time" }));
  await tick("Last 7 days", "radio");
  await done();
  const first = new Date(Date.now() - 7 * 86_400_000).toISOString();
  expect(last()).toEqual({ since: first });
  expect(filters()[1]).toBe("When: Last 7 days");
  await wait(3_600_000);
  await press("Refresh");
  expect(last()).toEqual({ since: new Date(Date.now() - 7 * 86_400_000).toISOString() });
  expect(searches()).toBe(3);
});

test("days can be chosen", async () => {
  await show("/everything");
  await find();
  await press("When: Any time");
  await tick("Choose dates", "radio");
  await done();
  expect(searches()).toBe(1);
  await press("When: Any time");
  await tick("Choose dates", "radio");
  await fill("To", "2026-12-24");
  await done();
  expect(last()).toEqual({ before: new Date(2026, 11, 25).toISOString() });
  await press(/^When: Until/);
  expect(screen.getByLabelText<HTMLInputElement>("To").value).toBe("2026-12-24");
});

test("with days that can't be searched, Done says why, and the dialog stays", async () => {
  await show("/everything");
  await find();
  await press("When: Any time");
  await tick("Choose dates", "radio");
  const [first, second] = ["From", "To"].map((name) =>
    screen.getByLabelText<HTMLInputElement>(name),
  );
  await fill("From", "2026-12-24");
  await fill("To", "2026-12-01");
  // Somebody may still be typing.
  expect(alerts()).toEqual([""]);
  await done();
  expect([alerts(), searches()]).toEqual([["The last day is before the first."], 1]);
  expect(document.activeElement).toBe(second);
  await fill("To", "2026-12-31");
  expect(alerts()).toEqual([""]);
  await fill("From", "0202-12-24");
  await done();
  expect(alerts()).toEqual(["jmail can’t search by that date."]);
  expect(document.activeElement).toBe(first);
  await tick("Any time", "radio");
  expect(alerts()).toEqual([""]);
  await done();
  expect([dialog(), searches()]).toEqual([null, 1]);
});

test("a day that was only partly typed isn't taken for an empty one", async () => {
  await show("/everything");
  await find();
  await press("When: Any time");
  await tick("Choose dates", "radio");
  const second = screen.getByLabelText<HTMLInputElement>("To");
  // Its value is then empty, and only this tells.
  Object.defineProperty(second, "validity", { value: { badInput: true } });
  await fill("From", "2026-12-24");
  await done();
  expect(alerts()).toEqual(["Type the whole date, or leave it empty."]);
  expect([document.activeElement, searches()]).toEqual([second, 1]);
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
  await done();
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
  await press("Unseen");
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
  await press("Unseen");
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
  await press("Unseen");
  expect(missing()[0]).toMatch(/^Before 15 December 2026|^Before December 1[56], 2026/);
  await wait(60_000);
  expect(searches()).toBe(2);
  const answer = later({ ...results(shed, leak), completeBackTo: second });
  await press("Search further back");
  await press("Searching further back…");
  expect([searches(), last()]).toEqual([3, { unseen: true, before: first }]);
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
  expect([searches(), last()]).toEqual([5, { unseen: true, before: second }]);
  expect([cards().length, missing(), alerts()]).toEqual([3, [], []]);
  expect(document.activeElement?.textContent).toContain("Leak");
  // A new search starts from the front.
  world.finds.set("home", results(roof));
  await press("Refresh");
  expect([cards(), last()]).toEqual([["Roof quote"], { unseen: true }]);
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
  await press("Unseen");
  expect(searches()).toBe(3);
  await after(tab.history.back);
  expect([filters()[0], button("Unseen").getAttribute("aria-pressed")]).toEqual([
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
