import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Rule, Thread } from "./core";
import { account, device, message, ORIGIN, rule, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** Which rule did something to the thread that is open. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const PATH = "/threads/home/kiaora";
const RULES = "/v1/accounts/home/rules";
const AT = "2026-12-30T00:15:00.123Z";

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
  });
  world = services();
  world.live.works = true;
  world.accounts = [account({ id: "home", name: "Home" })];
  world.labels.set("home", [
    { id: "lb_school", name: "School mail" },
    { id: "lb_money", name: "Money" },
  ]);
  rulesAre(rule("school"), rule("answers"));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function rulesAre(...rules: Rule[]): void {
  world.rules.set("home", { lists: [{ when: "message.arrives", rules }], afterEverything: [] });
}
type On = Partial<Thread["labels"][number]> & { id: string };
/** What core has of the thread. The first label is its place. */
function has(place: On, ...others: On[]): void {
  const labels = [place, ...others].map((one) => ({ by: "you", at: AT, ...one }));
  const now = thread({ id: "kiaora", subject: "Kia ora", place: place.id, labels });
  world.reads.set("kiaora", { thread: now, messages: [message()], more: false });
}
const after = (what: () => unknown, time = 0) =>
  act(async () => {
    what();
    await vi.advanceTimersByTimeAsync(time);
  });
/** Core says that the thread changed. */
const changes = () =>
  after(() => world.live.publish("/madeup-live/changes/home", '{"threads":["kiaora"]}'), 5_000);
async function open(path = PATH): Promise<void> {
  const phone = device((...call) => world.fetch(...call), world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  const session = createSession(page, tab);
  render(<App session={session} />);
  // Enough for what follows the start, and for the next fetch to begin at once.
  await after(() => void session.open(), 5_000);
}
const lines = () =>
  [...document.querySelectorAll("[aria-label='Done by rules'] li")].map((one) => one.textContent);
const asked = () => world.paths().filter((path) => path === RULES).length;
const link = (name: string) => screen.getByRole("link", { name });
const press = (one: Element) => after(() => fireEvent.click(one));
const where = () => new URL(tab.location.href).pathname;
/** The rules, once the test gives them. */
function later() {
  let give: (() => void) | undefined;
  const wait = new Promise<void>((done) => {
    give = done;
  });
  world.next.set(RULES, async () => {
    await wait;
    return Response.json(world.rules.get("home"));
  });
  return () => after(() => give?.());
}

test("an open thread says which rule labelled and moved it", async () => {
  has(
    { id: "now", by: "answers", from: "listen", at: "2026-12-30T02:00:00Z" },
    { id: "lb_school", by: "school" },
    { id: "flagged", by: "school", at: "2026-12-30T01:00:00Z" },
    { id: "lb_money" },
  );
  await open();
  // In the order that it was done.
  expect(lines()).toEqual([
    "Label School mail: by School",
    "Flagged: by School",
    "Moved from Listen to Now: by Answers",
  ]);
  expect(link("Answers").getAttribute("href")).toBe("/rules/home/answers");
  expect(asked()).toBe(1);
});

test.each<[string, On, string[]]>([
  ["a rule put a new one", { id: "now", by: "school" }, ["Put in Now: by School"]],
  ["core put a new one", { id: "inbox", by: "core" }, []],
  [
    "core brought one back",
    { id: "inbox", by: "core", from: "trash" },
    ["Moved from Trash to Sweep: by jmail itself"],
  ],
  [
    "a rule moved one from a place that the app doesn't know",
    { id: "now", by: "school", from: "attic" },
    ["Moved to Now: by School"],
  ],
  ["a rule put one where the app doesn't know", { id: "attic", by: "school" }, []],
  ["the user moved one", { id: "now", from: "inbox" }, []],
])("its place, when %s", async (_what, place, says) => {
  has(place);
  await open();
  expect(lines()).toEqual(says);
});

test("only what has a name and a rule is said, and nothing else asks for the rules", async () => {
  has({ id: "inbox", by: "core" }, { id: "lb_gone", by: "school" }, { id: "lb_money" });
  await open();
  expect(screen.getByText("Money")).toBeTruthy();
  expect(lines()).toEqual([]);
  expect(asked()).toBe(0);
});

test("labels that don't say who put them on are still labels", async () => {
  const now = thread({ id: "kiaora", place: "now" });
  const labels: unknown[] = [{ id: "now" }, { id: "lb_money" }];
  const read = { thread: { ...now, labels }, messages: [message()], more: false };
  const { fetch } = world;
  world.fetch = async (input, init) =>
    String(input instanceof Request ? input.url : input).includes("/threads/kiaora")
      ? Response.json(read)
      : fetch(input, init);
  await open();
  expect(screen.getByText("Money")).toBeTruthy();
  expect(lines()).toEqual([]);
});

test("the line is there before the name of its rule is", async () => {
  has({ id: "now", by: "school" });
  const give = later();
  await open();
  expect(lines()).toEqual(["Put in Now: by a rule"]);
  expect(screen.queryByRole("link", { name: /rule/ })).toBeNull();
  await give();
  expect(lines()).toEqual(["Put in Now: by School"]);
});

test("rules that don't come disturb nothing, and aren't asked for again", async () => {
  has({ id: "now", by: "school" });
  world.fetch = refusing(world.fetch);
  await open();
  expect(lines()).toEqual(["Put in Now: by a rule"]);
  expect(screen.queryAllByRole("alert").filter((one) => one.textContent)).toEqual([]);
  const before = refused;
  await changes();
  expect(refused).toBe(before);
});
let refused = 0;
const refusing =
  (fetch: typeof world.fetch): typeof world.fetch =>
  async (input, init) => {
    if (String(input instanceof Request ? input.url : input).endsWith("/rules")) {
      refused += 1;
      return new Response(null, { status: 500 });
    }
    return fetch(input, init);
  };

test("a rule that was deleted is said to be, with no link", async () => {
  has({ id: "now", by: "gone" });
  await open();
  expect(lines()).toEqual(["Put in Now: by a rule that was deleted"]);
  expect(screen.queryByRole("link", { name: /rule/ })).toBeNull();
});

test("the name leads to the rule, which is open there, and back again", async () => {
  has({ id: "now", by: "school" });
  const read = world.reads.get("kiaora");
  world.elsewhere.set("home", read ? [read.thread] : []);
  await open("/now");
  await press(screen.getByRole("link", { name: /Kia ora/ }));
  await press(link("School"));
  expect(where()).toBe("/rules/home/school");
  expect(screen.getByRole("button", { name: /^School/ }).getAttribute("aria-expanded")).toBe(
    "true",
  );
  await press(link("Conversation"));
  expect(where()).toBe(PATH);
  expect(lines()).toEqual(["Put in Now: by School"]);
  // The thread still knows the list that it was opened from.
  await press(screen.getAllByRole("link", { name: "Now" }).at(-1) ?? page.body);
  expect(where()).toBe("/now");
});

test("a line goes when its label does, and another comes with a name that is new", async () => {
  has({ id: "now", by: "school" });
  await open();
  rulesAre(rule("school"), rule("fresh"));
  has({ id: "desk", by: "fresh", from: "now" });
  const give = later();
  await changes();
  // It isn't among those that were there, but that doesn't mean that it was deleted.
  expect(lines()).toEqual(["Moved from Now to Desk: by a rule"]);
  await give();
  expect(lines()).toEqual(["Moved from Now to Desk: by Fresh"]);
});

test.each([
  ["the app keeps it there", false, [[0, 20]]],
  // Both would move it twice.
  ["the browser does, if it can", true, []],
])("what is being read stays when the lines above it change: %s", async (_who, can, moves) => {
  vi.stubGlobal("CSS", { supports: () => can });
  has({ id: "now" });
  await open();
  const scrolls = vi.spyOn(window, "scrollBy").mockReturnValue();
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function high(
    this: HTMLElement,
  ) {
    return this.className === "had" ? this.querySelectorAll("li").length * 20 : 0;
  });
  has({ id: "now", by: "school" });
  // At the top of the page, the title stays.
  vi.stubGlobal("scrollY", 0);
  await changes();
  expect(lines()).toHaveLength(1);
  expect(scrolls).not.toHaveBeenCalled();
  vi.stubGlobal("scrollY", 300);
  has({ id: "now", by: "school" }, { id: "flagged", by: "school" });
  await changes();
  expect(scrolls.mock.calls).toEqual(moves);
});
