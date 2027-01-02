import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { App } from "./app";
import type { Rule } from "./core";
import {
  account,
  copyOf,
  device,
  ORIGIN,
  rule,
  SAVED,
  services,
  startingRule,
  type Tab,
} from "./fakes";
import { createSession } from "./session";

/** What the page of the rules says of the starting rules. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const DEFAULTS = "/v1/default-rules";
const LACK = /^Starting rules you don’t have/;
const look = { run: "message", args: { message: { ref: "trigger.message" } } };
const suspect = { if: ["message.suspect", "is", [true]] };
const automatic = { if: ["message.automatic", "is", [true]] };
const join = startingRule("join");
const answers = startingRule("answers", { description: "As it was.", steps: [look, suspect] });
const answers2 = startingRule(
  "answers",
  { description: "As it is now.", steps: [look, automatic] },
  2,
);
const back = startingRule("back");
const read = startingRule("read", { when: "thread.moved", steps: [{ stop: true }] });

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  world = services();
  world.accounts = [account({ id: "home", name: "Home" })];
  world.starting = [join, answers2, back];
  has([copyOf(join), copyOf(answers), copyOf(back)]);
});
afterEach(cleanup);

function has(rules: Rule[], at = "home"): void {
  world.rules.set(at, {
    lists: [
      { when: "message.arrives", rules },
      { when: "thread.moved", rules: [] },
    ],
    afterEverything: [],
  });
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
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => after(() => fireEvent.click(button(name)));
const isThere = (name: string | RegExp) => screen.queryByRole("button", { name }) !== null;
const card = (name: string) =>
  button(new RegExp(`^${name}`)).closest("li") ?? document.createElement("li");
/** The section of those that an account doesn't have. */
const lack = () => button(LACK).closest("section") ?? document.createElement("section");
const marked = (name: string) =>
  [...card(name).querySelectorAll("ol")].map((steps) =>
    [...steps.children].flatMap((one, nth) => (one.textContent.includes("Differs") ? nth + 1 : [])),
  );
const kept = (nth = 0) => world.rules.get("home")?.lists[nth]?.rules.map(({ id }) => id);
const now = (id: string) =>
  world.rules
    .get("home")
    ?.lists.flatMap(({ rules }) => rules)
    .find((one) => one.id === id);
const last = () => world.ruleChanges.at(-1);
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const alerts = () =>
  screen
    .queryAllByRole("alert")
    .map((one) => one.textContent)
    .filter(Boolean);

test("a rule whose starting rule has changed shows both, with what differs", async () => {
  await open();
  expect(card("Answers").textContent).toContain("Changed");
  expect(card("Join").textContent).not.toContain("Changed");
  await press(/^Answers/);
  const { textContent: says } = card("Answers");
  expect(says).toContain("Your steps");
  expect(says).toContain("The starting rule has changed");
  expect(says).toContain("As it is now.");
  expect(says).not.toContain("You changed these steps");
  expect(marked("Answers")).toEqual([[2], [2]]);
});

test("the new steps come with their description, and nothing else of the rule changes", async () => {
  has([copyOf(join), copyOf(answers, { name: "Mine", enabled: false }), copyOf(back)]);
  await open("/rules/home/answers");
  await press("Use these steps: Mine");
  const { steps, description = "" } = answers2;
  expect(last()).toEqual([
    "PATCH",
    "answers",
    { steps, description, from: { id: "answers", rev: 2 } },
  ]);
  expect(now("answers")).toMatchObject({ name: "Mine", enabled: false, description, steps });
  expect(kept()).toEqual(["join", "answers", "back"]);
  expect(card("Mine").textContent).not.toContain("starting");
  expect(line()).toBe("Changed the steps of “Mine”");
  expect(document.activeElement).toBe(button(/^Mine/));
  await press("Undo");
  expect(now("answers")).toMatchObject({ description: "As it was.", steps: answers.steps });
  expect(line()).toBe("Brought back the steps of “Mine”");
  expect(isThere("See the starting steps: Mine")).toBe(true);
});

test("a description that is gone is taken off, and comes back", async () => {
  const { description: _gone, ...bare } = answers2;
  world.starting = [bare];
  await open("/rules/home/answers");
  await press("Use these steps: Answers");
  expect(last()?.[2]["description"]).toBe("");
  expect(now("answers")?.description).toBeUndefined();
  await press("Undo");
  expect(now("answers")?.description).toBe("As it was.");
});

test("what the user keeps isn't offered again, and can still be changed to", async () => {
  await open("/rules/home/answers");
  await press("Keep mine: Answers");
  expect(last()).toEqual(["PATCH", "answers", { from: { id: "answers", rev: 2 } }]);
  expect(line()).toBe("Kept your steps of “Answers”");
  expect(isThere("Undo")).toBe(false);
  expect(document.activeElement).toBe(button(/^Answers/));
  expect(card("Answers").textContent).not.toContain("Changed");
  expect(marked("Answers")).toEqual([[]]);
  await press("See the starting steps: Answers");
  expect(marked("Answers")).toEqual([[2], [2]]);
  expect(isThere("Keep mine: Answers")).toBe(false);
  await press("Hide the starting steps: Answers");
  await press("See the starting steps: Answers");
  await press("Use these steps: Answers");
  expect(now("answers")?.steps).toEqual(answers2.steps);
});

test("it says first that the user had changed the steps", async () => {
  has([copyOf(answers, { from: { id: "answers", rev: 1, edited: true } })]);
  await open("/rules/home/answers");
  expect(card("Answers").textContent).toContain("You changed these steps.");
});

test("a rule that has the new steps already is offered nothing", async () => {
  has([copyOf(answers, { steps: answers2.steps })]);
  await open("/rules/home/answers");
  expect(card("Answers").textContent).not.toMatch(/hanged|starting/);
});

test("if it changed once more, the newest steps show, and a line says so", async () => {
  await open("/rules/home/answers");
  world.starting = [join, { ...answers2, rev: 3, steps: [suspect, automatic] }, back];
  await press("Use these steps: Answers");
  expect(now("answers")?.steps).toEqual(answers.steps);
  expect(alerts()).toEqual([
    "“Answers” wasn’t changed. Its starting rule has changed again just now. Look at the new steps.",
  ]);
  expect(line()).toBeUndefined();
  expect(marked("Answers")).toEqual([[1], [2]]);
});

test("an undo before core has refused the new steps leaves what another device did", async () => {
  await open("/rules/home/answers");
  const other = copyOf(answers, { steps: [{ stop: true }] });
  has([copyOf(join), other, copyOf(back)]);
  let refuse: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    refuse = resolve;
  });
  world.next.set("/v1/accounts/home/rules/answers", async () => {
    await wait;
    return Response.json(
      { error: { kind: "invalid", fields: [{ in: "body", name: "/from/rev" }] } },
      { status: 400 },
    );
  });
  await press("Use these steps: Answers");
  await press("Undo");
  await after(() => refuse?.());
  expect(now("answers")?.steps).toEqual([{ stop: true }]);
});

test("steps that core doesn't take any more can't come back, and a line says so", async () => {
  await open("/rules/home/answers");
  await press("Use these steps: Answers");
  world.next.set("/v1/accounts/home/rules/answers", () =>
    Response.json(
      { error: { kind: "invalid", fields: [{ in: "body", name: "/steps/1" }] } },
      { status: 400 },
    ),
  );
  await press("Undo");
  expect(alerts()).toEqual([
    "“Answers” wasn’t changed back. jmail doesn’t take its old steps any more.",
  ]);
});

test("the starting rules that an account doesn't have are in a closed section", async () => {
  has([copyOf(join), copyOf(answers2)]);
  world.starting.push(read);
  await open();
  expect(button(LACK).textContent).toContain("2");
  expect(button(LACK).getAttribute("aria-expanded")).toBe("false");
  expect(isThere(/^Back/)).toBe(false);
  await press(LACK);
  await press(/^Read/);
  expect(card("Read").textContent).toContain("It goes under “Thread moved”.");
  expect(card("Read").querySelectorAll("ol")).toHaveLength(1);
  expect(isThere("Delete: Read")).toBe(false);
});

test("one that is added goes where a new account has it, and is on", async () => {
  has([copyOf(join), rule("bills"), copyOf(back)]);
  await open();
  await press(LACK);
  await press(/^Answers/);
  await press("Add: Answers");
  const { rev, ...as } = answers2;
  expect(last()).toEqual([
    "POST",
    "answers",
    { ...as, enabled: true, from: { id: "answers", rev }, position: { after: "join" } },
  ]);
  expect(kept()).toEqual(["join", "answers", "bills", "back"]);
  expect(isThere(LACK)).toBe(false);
  expect(line()).toBe("Added the rule “Answers”");
  expect(document.activeElement).toBe(button(/^Answers/));
  await press("Undo");
  expect(kept()).toEqual(["join", "bills", "back"]);
  expect(line()).toBe("Took out the rule “Answers” again");
  expect(isThere(LACK)).toBe(true);
});

test("one can go in a list that is empty, and last if nothing says where", async () => {
  world.starting = [join, read];
  has([rule("join"), rule("bills")]);
  await open();
  await press(LACK);
  for (const name of ["Read", "Join"]) {
    await after(() =>
      fireEvent.click(within(lack()).getByRole("button", { name: new RegExp(`^${name}`) })),
    );
    await press(`Add: ${name}`);
  }
  expect([kept(0), kept(1)]).toEqual([["join", "bills", "join-2"], ["read"]]);
});

test("a label that comes with a rule shows by its name", async () => {
  const blocked = startingRule("blocked", {
    steps: [{ do: "labelThread", args: { label: { id: "lb_blocked" } } }],
  });
  world.starting = [blocked];
  has([]);
  await open();
  await press(LACK);
  await press(/^Blocked/);
  const reach = world.fetch;
  world.fetch = async (input, init) => {
    if (init?.method === "POST") {
      world.labels.set("home", [{ id: "lb_blocked", name: "Not wanted" }]);
    }
    return reach(input, init);
  };
  await press("Add: Blocked");
  expect(card("Blocked").textContent).toContain("label: Not wanted");
});

test("if it can't be added, a line says why and it is still offered", async () => {
  has([copyOf(join), copyOf(answers2)]);
  await open();
  await press(LACK);
  await press(/^Back/);
  world.next.set("/v1/accounts/home/rules", () =>
    Response.json({ error: { kind: "overQuota" } }, { status: 409 }),
  );
  await press("Add: Back");
  expect(alerts()).toEqual(["“Back” wasn’t added. You can have up to 200 rules."]);
  expect([line(), button(LACK).textContent]).toEqual([undefined, expect.stringContaining("1")]);
});

test("a rule that another device made with the same ID isn't taken for the added one", async () => {
  has([copyOf(join), copyOf(answers2)]);
  await open();
  await press(LACK);
  await press(/^Back/);
  const other = rule("back", { name: "Somebody’s own", steps: [{ stop: true }] });
  has([copyOf(join), copyOf(answers2), other]);
  world.next.set("/v1/accounts/home/rules", async () =>
    Response.json(
      { error: { kind: "conflict", fields: [{ in: "body", name: "/id" }] } },
      { status: 409 },
    ),
  );
  await press("Add: Back");
  expect(screen.getByText(/^“Back” wasn’t added/)).toBeTruthy();
  expect(isThere("Undo")).toBe(false);
  expect(kept()).toEqual(["join", "answers", "back"]);
  // Now the app knows that the ID is taken. The section went away with its only rule, and is closed again.
  await press(LACK);
  await press(/^Back/);
  await press("Add: Back");
  expect(kept()).toContain("back-2");
});

test("an undo before core has refused to add a rule deletes nobody else's", async () => {
  has([copyOf(join), copyOf(answers2)]);
  await open();
  await press(LACK);
  await press(/^Back/);
  const other = rule("back", { name: "Somebody’s own", steps: [{ stop: true }] });
  has([copyOf(join), copyOf(answers2), other]);
  let refuse: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    refuse = resolve;
  });
  world.next.set("/v1/accounts/home/rules", async () => {
    await wait;
    return Response.json(
      { error: { kind: "conflict", fields: [{ in: "body", name: "/id" }] } },
      { status: 409 },
    );
  });
  await press("Add: Back");
  await press("Undo");
  await after(() => refuse?.());
  expect(kept()).toEqual(["join", "answers", "back"]);
  expect(isThere(/^Somebody/)).toBe(true);
});

test("a deleted copy is there to be added", async () => {
  await open("/rules/home/back");
  expect(isThere(LACK)).toBe(false);
  await press("Delete: Back");
  expect(isThere(LACK)).toBe(true);
});

test("without the starting rules the page works, and the user can try again", async () => {
  const reach = world.fetch;
  world.fetch = async (input, init) => {
    if (String(input instanceof Request ? input.url : input).endsWith(DEFAULTS)) {
      throw new TypeError("no network");
    }
    return reach(input, init);
  };
  await open("/rules/home/answers");
  expect(alerts()).toEqual([]);
  expect(screen.getByText(/^Couldn’t get the starting rules\./)).toBeTruthy();
  expect(isThere("Delete: Answers")).toBe(true);
  world.fetch = reach;
  await press("Try again");
  expect(screen.queryByText(/^Couldn’t get the starting rules\./)).toBeNull();
  expect(isThere("Keep mine: Answers")).toBe(true);
});

test("each account has its own", async () => {
  world.accounts = [account({ id: "home", name: "Home" }), account({ id: "work", name: "Work" })];
  has([copyOf(join), copyOf(answers2), copyOf(back)]);
  has([copyOf(join), copyOf(answers2)], "work");
  await open();
  const work = screen.getByRole("region", { name: "Work" });
  await after(() => fireEvent.click(within(work).getByRole("button", { name: LACK })));
  await after(() => fireEvent.click(within(lack()).getByRole("button", { name: /^Back/ })));
  await press("Add: Back");
  const kinds = world.rules.get("work")?.lists[0]?.rules.map(({ id }) => id);
  expect(kinds).toEqual(["join", "answers", "back"]);
  expect(kept()).toEqual(["join", "answers", "back"]);
});
