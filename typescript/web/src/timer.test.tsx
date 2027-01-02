import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Rule } from "./core";
import { account, device, ORIGIN, rule, SAVED, services, type Tab, thread } from "./fakes";
import { createSession, type Session } from "./session";

/** The values that a rule gives a timer, and reads from one. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const ofThread = { thread: { ref: "trigger.thread" } };
const setTimer = { do: "setTimer", args: { ...ofThread, at: { ref: "trigger.now" } } };
const itsTime = [
  { run: "timer", args: ofThread },
  { if: ["timer.next", "exists"] },
  { do: "moveThread", args: { ...ofThread, place: { ref: "timer.next" } } },
];

let world: ReturnType<typeof services>;
let tab: Tab;
let session: Session;

beforeEach(() => {
  world = services();
  world.accounts = [account({ id: "home", name: "Home", threads: [thread({ id: "kiaora" })] })];
  world.labels.set("home", [{ id: "lb_school", name: "School mail" }]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Opens the first of these rules in the editor. */
async function edit(steps: Rule["steps"], ...others: Rule[]): Promise<void> {
  const rules = [rule("mine", { when: "time.comes", name: "Mine", steps }), ...others];
  world.rules.set("home", { lists: [{ when: "time.comes", rules }], afterEverything: [] });
  await open("/rules/home/mine");
  await press("Edit: Mine");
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
async function open(path = "/rules"): Promise<void> {
  const phone = device((...call) => world.fetch(...call), world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => after(() => fireEvent.click(button(name)));
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const write = (name: string, value: string) =>
  after(() => fireEvent.change(field(name), { target: { value } }));
/** Picks what is called this from a list. */
const pick = (name: string, wanted: string) => {
  const one = [...field(name).querySelectorAll("option")].find(
    ({ textContent }) => textContent === wanted,
  );
  if (!one) {
    throw new Error(`there is no ${wanted}`);
  }
  return write(name, one.value);
};
const options = (name: string) =>
  [...field(name).querySelectorAll("option")].map(({ textContent }) => textContent);
const chosen = (name: string) =>
  [...field(name).querySelectorAll("option")].find(({ value }) => value === field(name).value)
    ?.textContent;
const wrongs = () =>
  [...document.querySelectorAll(".row .wrong")]
    .map(({ textContent }) => textContent)
    .filter(Boolean);
const kept = () => world.rules.get("home")?.lists[0]?.rules[0]?.steps;
const focus = () => document.activeElement;
const ADD = "A value of its own";
const ANOTHER = "Timer › another name…";
const nameNth = (nth: number, name: string) => {
  const box = screen.getAllByLabelText("name")[nth] ?? document.body;
  return after(() => fireEvent.change(box, { target: { value: name } }));
};

test("a timer gets values of any sort, under names that the user writes", async () => {
  await edit([setTimer]);
  await press(/^1 Do/);
  await press(ADD);
  expect(focus()).toBe(field("name"));
  await write("name", "next");
  expect(chosen("value")).toBe("Choose…");
  await pick("value", "Archive");
  await press(ADD);
  await nameNth(1, "what");
  const [, second] = screen.getAllByLabelText<HTMLSelectElement>("value");
  await after(() => second && fireEvent.change(second, { target: { value: '"number"' } }));
  await write("what, written here", "7");
  await press("Close this step");
  expect(button(/^1 Do/).textContent).toContain("next: Archive, what: 7");
  await press("Save");
  expect(kept()).toEqual([
    { do: "setTimer", args: { ...setTimer.args, next: { id: "archive" }, what: 7 } },
  ]);
});

test("one can be renamed, changed and taken out", async () => {
  const args = { ...setTimer.args, next: "3", again: true, count: 3 };
  await edit([{ do: "setTimer", args }]);
  // So that a text can be told from a number.
  expect(button(/^1 Do/).textContent).toContain("next: “3”, again: yes, count: 3");
  await press(/^1 Do/);
  await press("Take out: next");
  expect(focus()).toBe(button(ADD));
  await nameNth(0, "count");
  expect(wrongs()).toEqual(["There are two values called “count”."]);
  await press("Save");
  expect(world.ruleChanges).toEqual([]);
  await nameNth(0, "counted");
  expect(wrongs().filter((one) => !one?.includes("fixing first"))).toEqual([]);
  const [first] = screen.getAllByLabelText<HTMLSelectElement>("value");
  await after(() => first && fireEvent.change(first, { target: { value: "false" } }));
  await press("Save");
  expect(kept()).toEqual([
    { do: "setTimer", args: { ...setTimer.args, counted: false, count: 3 } },
  ]);
});

test("what is missing, and a name that can't be, are said at the step", async () => {
  await edit([setTimer]);
  await press(/^1 Do/);
  await press(ADD);
  expect(wrongs()).toEqual([]);
  await press("Save");
  expect(wrongs()[0]).toBe("Give the value a name.");
  await write("name", "at");
  expect(wrongs()).toContain("“at” can’t be the name of a value that you add.");
  await write("name", "next day");
  expect(wrongs().join(" ")).toContain("“next day” can’t be a name.");
  await write("name", "nextDay");
  expect(wrongs()[0]).toBe("Say what “nextDay” is.");
  await pick("value", "A number, written here");
  await write("nextDay, written here", "soon");
  expect(wrongs()).toContain("Say what “nextDay” is.");
});

test("there can be as many as core says", async () => {
  const own = Object.fromEntries(Array.from({ length: 9 }, (_, nth) => [`v${nth}`, nth]));
  await edit([{ do: "setTimer", args: { ...setTimer.args, ...own } }]);
  await press(/^1 Do/);
  await press(ADD);
  expect(screen.queryByRole("button", { name: ADD })).toBeNull();
});

test("a starting rule that reads one can be changed", async () => {
  await edit(itsTime);
  await press(/^2 If/);
  expect(chosen("value")).toBe("Timer › next");
  await pick("compare", "is");
  await pick("Or something else", "Archive");
  await pick("Or something else", "A number, written here");
  await write("any of", "7");
  await press(/^3 Do/);
  expect(chosen("place")).toBe("Timer › next");
  await pick("place", "Now");
  await press("Save");
  expect(kept()).toEqual([
    itsTime[0],
    { if: ["timer.next", "is", [{ id: "archive" }, 7]] },
    { do: "moveThread", args: { ...ofThread, place: { id: "now" } } },
  ]);
});

test("the names of the account's rules are there to choose, and another can be written", async () => {
  const other = rule("other", {
    when: "time.comes",
    steps: [{ do: "setTimer", args: { ...setTimer.args, goTo: { id: "now" } } }],
  });
  await edit([{ run: "timer", args: ofThread }], other);
  await press("Add a step: If");
  expect(options("value")).toEqual(
    expect.arrayContaining(["Timer › at", "Timer › by", "Timer › goTo", ANOTHER]),
  );
  await pick("value", ANOTHER);
  expect(chosen("value")).toBe(ANOTHER);
  await press("Save");
  expect(wrongs()).toContain("Write the name of the value.");
  // On the way it is one of the list.
  for (const name of ["goTo", "goToday"]) {
    await write("Name of the value", name);
  }
  await write("any of", "yes");
  await press("Close this step");
  expect(button(/^2 If/).textContent).toContain("Timer › goToday is “yes”");
  await press(/^2 If/);
  expect(field("Name of the value").value).toBe("goToday");
  await press("Save");
  expect(kept()?.[1]).toEqual({ if: ["timer.goToday", "is", ["yes"]] });
});

test("what isn't a number holds the rule back, and isn't lost as one", async () => {
  await edit([itsTime[0] ?? {}, { if: ["timer.count", "is", [3]] }]);
  await press(/^2 If/);
  await pick("Or something else", "A number, written here");
  await write("any of", "four");
  await press("Save");
  expect(wrongs()).toContain("Compare it with a number.");
  await write("any of", "4");
  await press("Save");
  expect(kept()?.[1]).toEqual({ if: ["timer.count", "is", [3, 4]] });
});
