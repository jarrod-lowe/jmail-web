import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Rule } from "./core";
import { account, API, device, ORIGIN, rule, SAVED, services, type Tab, thread } from "./fakes";
import { createSession, type Session } from "./session";

/** Making a rule on the page of the rules. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const RULES = "/v1/accounts/home/rules";
let world: ReturnType<typeof services>;
let tab: Tab;
let session: Session;

beforeEach(() => {
  world = services();
  world.accounts = [account({ id: "home", name: "Home", threads: [thread({ id: "kiaora" })] })];
  world.labels.set("home", [
    { id: "lb_school", name: "School mail" },
    { id: "lb_bills", name: "Bills" },
  ]);
  has([rule("join"), rule("bills")]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** What is in the list for messages. The other is empty. */
const has = (rules: Rule[]) =>
  world.rules.set("home", {
    lists: [
      { when: "message.arrives", rules },
      { when: "time.comes", rules: [] },
    ],
    afterEverything: [rule("no-place", { name: "No place yet" })],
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
const wrongs = () =>
  [...document.querySelectorAll(".row .wrong")]
    .map(({ textContent }) => textContent)
    .filter(Boolean);
const focus = () => document.activeElement;
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const isHeldBack = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

const keptIn = (nth: number) => world.rules.get("home")?.lists[nth]?.rules ?? [];
const ids = () => keptIn(0).map(({ id }) => id);
const pluses = () =>
  screen
    .queryAllByRole("button", { name: /^New rule (above|at|in)/ })
    .map((one) => one.getAttribute("aria-label"));
/** The cards, from the top. */
const cards = () =>
  [...document.querySelectorAll(".row .about > bdi:first-child")].map((one) => one.textContent);
const OVER_BILLS = "New rule above “Bills”";
/** Writes the least that a rule needs. */
async function fill(name: string): Promise<void> {
  await write("Name", name);
  await press("Add a step: Stop");
}
const refuse = (status: number, error: object) =>
  world.next.set(RULES, async () => Response.json({ error }, { status }));

test("there is a line for a new rule over, between and under the rules of each list", async () => {
  await open();
  expect(pluses()).toEqual([
    "New rule above “Join”",
    OVER_BILLS,
    "New rule at the end of “Message arrives”",
    "New rule in “Time comes”",
  ]);
});

test("a new rule begins where its line was, and is saved there, turned on", async () => {
  await open();
  await press(OVER_BILLS);
  expect(cards()).toEqual(["Join", "New rule", "Bills", "No place yet"]);
  expect(focus()).toBe(field("Name"));
  expect(pluses()).toEqual([]);
  expect(isHeldBack()).toBe(false);
  await fill("School");
  expect(button(/^School/).textContent).toContain("Not saved");
  expect(isHeldBack()).toBe(true);
  expect(world.ruleChanges).toEqual([]);
  await press("Save");
  expect(ids()).toEqual(["join", "school", "bills"]);
  expect(keptIn(0)[1]).toMatchObject({ name: "School", enabled: true, steps: [{ stop: true }] });
  expect(keptIn(0)[1]).not.toHaveProperty("description");
  expect(cards()).toEqual(["Join", "School", "Bills", "No place yet"]);
  expect(focus()).toBe(button(/^School/));
  expect(button(/^School/).getAttribute("aria-expanded")).toBe("true");
  expect(button("Edit: School")).toBeTruthy();
  expect(line()).toContain("Saved the rule “School”");
  expect(pluses()).toHaveLength(5);
  expect(isHeldBack()).toBe(false);
});

test("the first rule of a list is for its event", async () => {
  await open();
  await press("New rule in “Time comes”");
  await fill("Later");
  await press("Save");
  expect(keptIn(1)).toMatchObject([{ id: "later", when: "time.comes" }]);
  expect(ids()).toEqual(["join", "bills"]);
});

test("cancel takes it away, and its line has the focus again", async () => {
  await open();
  await press(OVER_BILLS);
  await fill("School");
  await press("Cancel");
  expect(cards()).toEqual(["Join", "Bills", "No place yet"]);
  expect(focus()).toBe(button(OVER_BILLS));
  expect(world.ruleChanges).toEqual([]);
});

test("it moves up and down before it is saved", async () => {
  await open();
  await press(OVER_BILLS);
  await write("Name", "School");
  await press("Move down: School");
  expect(cards()).toEqual(["Join", "Bills", "School", "No place yet"]);
  expect(focus()).toBe(button("Move down: School"));
  expect(button("Move down: School").getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByText("“School” is now 3 of 3")).toBeTruthy();
  await press("Move up: School");
  await press("Move up: School");
  await press("Add a step: Stop");
  // An open step has such buttons of its own.
  await press("Move down: School");
  expect(focus()).toBe(button("Move down: School"));
  await press("Move up: School");
  await press("Save");
  expect(ids()).toEqual(["school", "join", "bills"]);
});

test("it stays by its neighbours while the list changes, and while another page shows", async () => {
  await open();
  await press(OVER_BILLS);
  await fill("School");
  await after(() => session.go("/"));
  expect(isHeldBack()).toBe(true);
  has([rule("first"), rule("join"), rule("second"), rule("bills")]);
  await after(() => session.go("/rules"));
  expect(cards()).toEqual(["First", "Join", "School", "Second", "Bills", "No place yet"]);
  expect(field("Name").value).toBe("School");
  // What it went under is gone by the time that it is saved.
  has([rule("first"), rule("bills")]);
  await press("Save");
  expect(ids()).toEqual(["first", "school", "bills"]);
});

test("it gets another ID by itself if its own is taken, or means something to core", async () => {
  has([rule("school")]);
  await open();
  await press("New rule above “School”");
  await fill("School");
  await press("Save");
  expect(ids()).toEqual(["school-2", "school"]);
  // Another device has made one meanwhile.
  has([rule("school"), rule("school-2"), rule("kura")]);
  await press("New rule at the end of “Message arrives”");
  await fill("Kura");
  await press("Save");
  expect(ids()).toContain("kura-2");
  await press("New rule at the end of “Message arrives”");
  await fill("You");
  await press("Save");
  expect(ids()).toContain("you-2");
  expect(wrongs()).toEqual([]);
});

test("what is missing or refused is said as for any rule, and it stays", async () => {
  await open();
  await press(OVER_BILLS);
  await press("Save");
  expect(wrongs()).toEqual([
    "Give it a name.",
    "Add at least one step.",
    "2 things need fixing first.",
  ]);
  expect(focus()).toBe(field("Name"));
  await fill("School");
  refuse(400, { kind: "invalid", fields: [{ in: "body", name: "/steps/0", why: "malformed" }] });
  await press("Save");
  expect(wrongs()).toEqual([
    "This isn’t written as jmail needs it.",
    "“School” wasn’t saved. Something in it needs fixing first.",
  ]);
  refuse(409, { kind: "overQuota" });
  await press("Save");
  expect(wrongs()).toEqual(["“School” wasn’t saved. You can have up to 200 rules."]);
  await press("Save");
  expect(ids()).toEqual(["join", "school", "bills"]);
});

test("a rule that core made without its answer coming back isn't made twice", async () => {
  await open();
  await press(OVER_BILLS);
  await fill("School");
  const reach = world.fetch;
  world.fetch = async (input, init) => {
    const answer = await reach(input, init);
    if (init?.method === "POST" && input === `${API}${RULES}`) {
      throw new TypeError("no network");
    }
    return answer;
  };
  await press("Save");
  expect(ids()).toEqual(["join", "school", "bills"]);
  expect(cards()).toEqual(["Join", "School", "Bills", "No place yet"]);
  expect(document.querySelector(".editor")).toBeNull();
});

test("nor if nobody could say so until it is saved again, with another name by then", async () => {
  await open();
  await press(OVER_BILLS);
  await fill("School");
  const reach = world.fetch;
  let isGone = false;
  world.fetch = async (input, init) => {
    const isOfRules = input === `${API}${RULES}`;
    const answer = isGone && isOfRules ? undefined : await reach(input, init);
    isGone ||= isOfRules && init?.method === "POST";
    if (!answer || (isGone && isOfRules)) {
      throw new TypeError("no network");
    }
    return answer;
  };
  await press("Save");
  await press("Save");
  expect(wrongs()).toHaveLength(1);
  world.fetch = reach;
  await write("Name", "Kura");
  await press("Move up: Kura");
  // It is still the same one after a refusal.
  world.next.set(`${RULES}/school`, () =>
    Response.json({ error: { kind: "invalid", fields: [] } }, { status: 400 }),
  );
  await press("Save");
  expect(wrongs()).toEqual(["“Kura” wasn’t saved. jmail doesn’t take it like this."]);
  // Nor is it done if only its place isn't right.
  await write("Name", "School");
  world.fetch = (input, init) =>
    init?.method === "PATCH" ? Promise.reject(new TypeError("no network")) : reach(input, init);
  await press("Save");
  expect(wrongs()).toHaveLength(1);
  expect(ids()).toEqual(["join", "school", "bills"]);
  world.fetch = reach;
  await write("Name", "Kura");
  await press("Save");
  expect(ids()).toEqual(["school", "join", "bills"]);
  expect(cards()).toEqual(["Kura", "Join", "Bills", "No place yet"]);
  await press("Undo");
  expect(ids()).toEqual(["join", "bills"]);
});

test("the only rule of a list is found again after two lost answers", async () => {
  has([]);
  await open();
  await press("New rule in “Message arrives”");
  await fill("School");
  const reach = world.fetch;
  let isGone = true;
  world.fetch = async (input, init) => {
    const isOfRules = input === `${API}${RULES}` || input === `${API}${RULES}/school`;
    const answer = await reach(input, init);
    if (isOfRules && (isGone || init?.method === "PATCH")) {
      throw new TypeError("no network");
    }
    return answer;
  };
  await press("Save");
  expect(wrongs()).toHaveLength(1);
  isGone = false;
  await write("Name", "Kura");
  await press("Save");
  expect(ids()).toEqual(["school"]);
  expect(cards()).toEqual(["Kura", "No place yet"]);
  expect(document.querySelector(".editor")).toBeNull();
});

test("undo deletes it, unless it was changed since", async () => {
  await open();
  await press(OVER_BILLS);
  await fill("School");
  await press("Save");
  await press("Undo");
  expect(ids()).toEqual(["join", "bills"]);
  expect(line()).toContain("Took out the rule “School” again");
  await press(OVER_BILLS);
  await fill("Kura");
  await press("Save");
  has([rule("join"), rule("kura", { name: "Kura", steps: [] })]);
  await press("Undo");
  expect(ids()).toEqual(["join", "kura"]);
  expect(document.body.textContent).toContain(
    "“Kura” wasn’t taken out. It has been changed since.",
  );
});

test("a rule can begin with something in it, and there is one at a time", async () => {
  await open("/");
  const place = { above: ["join"], below: [] };
  const begin = (name: string) =>
    session.newRule("home", "message.arrives", place, { name, steps: [{ stop: true }] });
  const [one, other] = [begin("Pool"), begin("Other")];
  expect([one, other]).toEqual([true, false]);
  await after(() => session.go("/rules"));
  expect(cards()).toEqual(["Join", "Pool", "Bills", "No place yet"]);
  expect(field("Name").value).toBe("Pool");
  expect(pluses()).toEqual([]);
});
