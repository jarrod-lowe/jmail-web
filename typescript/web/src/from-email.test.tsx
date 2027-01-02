import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Message } from "./core";
import { account, device, message, ORIGIN, rule, SAVED, services, type Tab, thread } from "./fakes";
import { createSession, type Session } from "./session";

/** Starting a rule from an email. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const RULES = "/v1/accounts/home/rules";
const PARTS = "/v1/rule-parts";
const SWIM = "swim".padEnd(26, "a");
const EMAIL = `/threads/home/${SWIM}`;
type Person = Message["participants"][number];
const from: Person = {
  role: "from",
  kind: "email",
  value: "enrol@westhill.example",
  name: "Westhill Pools",
};
const sam: Person = { role: "to", kind: "email", value: "sam@example.com" };
let world: ReturnType<typeof services>;
let tab: Tab;
let session: Session;

beforeEach(() => {
  world = services();
  has(message({ title: "Term 1", participants: [from, sam], senderKind: "organisation" }));
  const join = rule("join", { steps: [{ do: "joinThread", args: {} }] });
  world.rules.set("home", {
    lists: [{ when: "message.arrives", rules: [join, rule("bills")] }],
    afterEverything: [],
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function has(...messages: Message[]): void {
  const swim = thread({ id: SWIM, subject: "Term 1" });
  world.accounts = [account({ id: "home", name: "Home", threads: [swim] })];
  world.reads.set(SWIM, { thread: swim, messages, more: false });
}
const after = (what: () => unknown) =>
  act(async () => {
    what();
    await new Promise((done) => {
      setTimeout(done, 20);
    });
  });
async function open(path = EMAIL): Promise<void> {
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
const field = (name: string) => screen.getByLabelText<HTMLSelectElement>(name);
const choose = (name: string, label: string) => {
  const box = field(name);
  const one = [...box.options].find(({ textContent }) => textContent === label);
  return after(() => fireEvent.change(box, { target: { value: one?.value ?? "not there" } }));
};
const options = (name: string) => [...field(name).options].map(({ textContent }) => textContent);
const ticks = () => screen.queryAllByRole<HTMLInputElement>("checkbox");
const tick = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("checkbox", { name })));
const title = () => document.querySelector("dialog h2")?.textContent;
const text = () => document.querySelector("dialog")?.textContent;
const where = () => new URL(tab.location.href).pathname;
const cards = () =>
  [...document.querySelectorAll(".row .about > bdi:first-child")].map((one) => one.textContent);
const lines = () =>
  [...document.querySelectorAll(".editor ol > li")].map((one) => one.textContent ?? "");
const kept = () => world.rules.get("home")?.lists[0]?.rules ?? [];
const DOMAINS = "domains contains westhill.example";
const broken = async () => new Response("", { status: 400 });

test("it says what the email has, with nothing ticked", async () => {
  await open();
  await press("Make a rule");
  expect(title()).toBe("What should the rule check?");
  expect(ticks().map(({ labels }) => labels?.[0]?.textContent)).toEqual([
    "from is enrol@westhill.example",
    DOMAINS,
    "to contains sam@example.com",
    "subject is Term 1",
    "sender kind is organisation",
  ]);
  expect(ticks().some(({ checked }) => checked)).toBe(false);
});

test("it is on each message that came in, and on none that the user sent", async () => {
  has(message(), message({ direction: "out" }));
  await open();
  for (const closed of document.querySelectorAll<HTMLElement>(".message [aria-expanded=false]")) {
    await after(() => fireEvent.click(closed));
  }
  expect(document.querySelectorAll(".message [aria-expanded=true]")).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: "Make a rule" })).toHaveLength(1);
});

test("then the rule is in its place, with what was ticked and an open action", async () => {
  await open();
  await press("Make a rule");
  await tick(DOMAINS);
  await tick("subject is Term 1");
  await tick("subject is Term 1");
  await press("Next");
  expect(where()).toBe("/rules/home/+");
  expect(document.querySelector("dialog")).toBeNull();
  expect(cards()).toEqual(["Join", "Westhill Pools", "Bills"]);
  expect(document.activeElement).toBe(field("action"));
  expect(button(/^Westhill Pools/).textContent).toContain("Not saved");
  expect(lines()).toHaveLength(3);
  expect(lines()[0]).toContain("Message message: trigger › message");
  expect(lines()[1]).toContain("Message › domains contains westhill.example");
  expect(field("action").value).toBe("");
  expect(world.ruleChanges).toEqual([]);

  await choose("action", "Move thread");
  await choose("place", "Archive");
  await press("Save");
  expect(kept()[1]).toMatchObject({
    id: "westhill-pools",
    name: "Westhill Pools",
    steps: [
      { run: "message", args: { message: { ref: "trigger.message" } } },
      { if: ["message.domains", "contains", ["westhill.example"]] },
      { do: "moveThread", args: { thread: { ref: "message.thread" }, place: { id: "archive" } } },
    ],
  });
  expect(document.querySelector("[role=alert]")).toBeNull();
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Conversation" })));
  expect(where()).toBe(EMAIL);
});

test("a thread can be this conversation, in a rule from an email", async () => {
  await open();
  await press("Make a rule");
  await press("Next");
  await choose("action", "Join thread");
  expect(options("thread")).toContain("This conversation");
  await choose("thread", "This conversation");
  expect(lines()[1]).not.toContain(SWIM);
  await press("Close this step");
  expect(lines()[1]).toContain("thread: This conversation");
  await press("Save");
  expect(kept()[1]?.steps[1]).toEqual({
    do: "joinThread",
    args: { message: { ref: "trigger.message" }, thread: { id: SWIM } },
  });
  // Nothing says which one it is from then on.
  expect(document.querySelector(".row ol")?.textContent).toContain("one certain thread");
});

test("no other rule can have this conversation", async () => {
  await open("/rules");
  await press(/^New rule above “Bills”/);
  await press("Add a step: Do");
  await choose("action", "Join thread");
  expect(options("thread")).toContain("New thread");
  expect(options("thread")).not.toContain("This conversation");
});

test("a new rule that isn't saved stays, and there is a way to it", async () => {
  await open("/rules");
  await press(/^New rule above “Join”/);
  await after(() => fireEvent.change(field("Name"), { target: { value: "Mine" } }));
  await after(() => session.go(EMAIL));
  await press("Make a rule");
  expect(ticks()).toEqual([]);
  expect(text()).toContain("You have a new rule that isn’t saved yet.");
  await press("Go to it");
  expect(cards()).toEqual(["Mine", "Join", "Bills"]);
  expect(document.activeElement).toBe(button(/^Mine/));
});

test("one that nothing was written in gives way", async () => {
  await open("/rules");
  await press(/^New rule above “Join”/);
  await after(() => session.go(EMAIL));
  await press("Make a rule");
  await press("Next");
  expect(cards()).toEqual(["Join", "Westhill Pools", "Bills"]);
});

test.each([PARTS, RULES])(
  "if %s can't be had, it says so, and can be asked again",
  async (path) => {
    world.next.set(path, broken);
    await open();
    await press("Make a rule");
    expect(ticks()).toEqual([]);
    expect(text()).toContain("Couldn’t get what a rule can check.");
    await press("Try again");
    expect(ticks()).toHaveLength(5);
  },
);

test("the ticks stay if the rules can't be had again", async () => {
  await open();
  await press("Make a rule");
  await tick(DOMAINS);
  world.next.set(RULES, broken);
  world.next.set(PARTS, broken);
  await after(() => session.getRulesOf("home"));
  expect(ticks().filter(({ checked }) => checked)).toHaveLength(1);
  world.next.set(RULES, broken);
  await press("Next");
  expect(cards()).toEqual(["Join", "Westhill Pools", "Bills"]);
  expect(document.body.textContent).toContain("Couldn’t refresh.");
});

test("an email to many shows a few of them first, and a rule has room for so many", async () => {
  const others = Array.from({ length: 30 }, (_, nth) => ({ ...sam, value: `p${nth}@example.com` }));
  has(message({ participants: [from, ...others] }));
  await open();
  await press("Make a rule");
  expect(ticks()).toHaveLength(9);
  await press("Show 25 more addresses");
  expect(ticks()).toHaveLength(34);
  for (const one of ticks().slice(0, 18)) {
    await after(() => fireEvent.click(one));
  }
  expect(ticks().filter(({ disabled }) => disabled)).toHaveLength(16);
  await tick(DOMAINS);
  expect(ticks().filter(({ disabled }) => disabled)).toHaveLength(0);
});

test("the address of a new rule that isn't there shows the rules", async () => {
  await open("/rules/home/+");
  expect(cards()).toEqual(["Join", "Bills"]);
  expect(document.querySelector("[role=alert]")).toBeNull();
});
