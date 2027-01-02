import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Thread } from "./core";
import { account, device, message, on, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** Choosing several threads in a list, and what can be done with them. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const HOME = "/v1/accounts/home";
const at = (minute: number) => `2026-12-30T00:${String(minute).padStart(2, "0")}:00Z`;
const HOUSE = { id: "lb_house", name: "House" };
const MONEY = { id: "lb_money", name: "Money" };
const CAMPING = { id: "lb_camping", name: "Camping" };

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  world = services();
  world.labels.set("home", [HOUSE, MONEY, CAMPING]);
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

const bill = (more: Partial<Thread> = {}) =>
  thread({ id: "bill", subject: "Bill", lastAt: at(8), arrived: 8, ...on("lb_house"), ...more });
const tent = (more: Partial<Thread> = {}) =>
  thread({ id: "tent", subject: "Tent", lastAt: at(7), arrived: 7, ...more });
const claim = (more: Partial<Thread> = {}) =>
  thread({
    id: "claim",
    subject: "Claim",
    lastAt: at(5),
    arrived: 5,
    place: "desk",
    ...on("lb_house", "flagged"),
    ...more,
  });

async function open(
  path = "/",
  sweep: Thread[] = [bill(), tent()],
  elsewhere: Thread[] = [claim()],
): Promise<void> {
  world.accounts = [account({ id: "home", name: "Home", threads: sweep })];
  world.elsewhere.set("home", elsewhere);
  for (const one of [...sweep, ...elsewhere]) {
    world.reads.set(one.id, { thread: one, messages: [message()], more: false });
  }
  await start(path);
}
async function start(path: string): Promise<void> {
  const phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => after(() => fireEvent.click(button(name)));
const follow = (name: RegExp) => after(() => fireEvent.click(screen.getByRole("link", { name })));
const choose = async (...subjects: string[]) => {
  for (const subject of subjects) {
    await press(`Choose: ${subject}`);
  }
};
const chosen = () =>
  screen
    .getAllByRole("button", { name: /^Choose: / })
    .filter((one) => one.getAttribute("aria-pressed") === "true")
    .map((one) => one.getAttribute("aria-label")?.slice(8));
const cards = () =>
  screen
    .queryAllByRole("button", { name: /^Choose: / })
    .map((one) => one.getAttribute("aria-label")?.slice(8));
const bar = () => screen.queryByRole("region", { name: "Chosen threads" });
const deeds = () =>
  within(bar() ?? document.body)
    .getAllByRole("button")
    .map((one) => one.textContent);
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const problem = () => document.querySelector(".moved [role=alert]")?.textContent;
const boxes = () =>
  screen
    .getAllByRole<HTMLInputElement>("checkbox")
    .map(
      (one) =>
        `${one.parentElement?.textContent ?? ""}${one.indeterminate ? " –" : one.checked ? " ✓" : ""}`,
    );
const tick = (name: string) => after(() => fireEvent.click(screen.getByRole("checkbox", { name })));
const MODIFY = `${HOME}/threads:modify`;
/** The last changes, by their threads. */
const sent = (number: number) =>
  Object.fromEntries(
    world.changes
      .slice(-number)
      .map(({ id, place, seen, putOn, takeOff }) => [id, { place, seen, putOn, takeOff }]),
  );
const calls = () => world.paths().filter((path) => path.endsWith("/threads:modify")).length;
/** What core says to the next change. */
const answers = (...results: { id: string; thread?: Thread; problem?: string }[]) =>
  world.next.set(MODIFY, () => Response.json({ threads: results }));

const pipit = (more: Partial<Thread> = {}) =>
  thread({ id: "pipit", subject: "Pipit", lastAt: at(6), arrived: 6, seen: false, ...more });
const three = () => [bill(), tent(), pipit()];

test("the letter starts choosing, and then the whole card chooses, and opens nothing", async () => {
  await open("/", three());
  expect(bar()).toBeNull();
  expect(button("Choose: Bill").getAttribute("aria-pressed")).toBe("false");
  await choose("Bill");
  expect(chosen()).toEqual(["Bill"]);
  expect(document.activeElement?.tagName).not.toBe("A");
  expect(screen.queryByRole("link", { name: /Tent/ })).toBeNull();
  await choose("Tent");
  expect(bar()?.querySelector("strong")?.textContent).toBe("2 chosen");
  expect(deeds()).toEqual(["Choose all", "", "Move", "Label", "Flag", "Unseen", "Trash", "Spam"]);
  await choose("Bill", "Tent");
  expect(bar()).toBeNull();
  expect(screen.getByRole("link", { name: /Tent/ })).toBeTruthy();
});

const said = () => document.querySelector("main ~ [aria-live]")?.textContent;

test("a screen reader hears how many are chosen", async () => {
  await open("/", three());
  await choose("Bill");
  expect(said()).toBe("1 chosen");
  await choose("Bill");
  expect(said()).toBe("");
});

test.each<[string, () => unknown]>([
  ["the close button", () => press("Stop choosing")],
  ["Escape", () => after(() => fireEvent.keyDown(document.body, { key: "Escape" }))],
])("%s ends choosing, and the focus is on the card", async (_name, end) => {
  await open("/", three());
  await choose("Tent", "Pipit");
  button("Stop choosing").focus();
  await end();
  expect(bar()).toBeNull();
  expect(document.activeElement?.getAttribute("href")).toBe("/threads/home/pipit");
  expect(world.changes).toEqual([]);
});

test("going to another list ends choosing, and it doesn't come back with the list", async () => {
  await open("/", three());
  await choose("Tent");
  await follow(/^Now/);
  expect(bar()).toBeNull();
  await after(tab.history.back);
  expect(cards()).toEqual(["Bill", "Tent", "Pipit"]);
  expect(bar()).toBeNull();
  expect(chosen()).toEqual([]);
});

test("the chosen move in one request, and Undo puts each back where it was", async () => {
  await open("/everything", three());
  await choose("Bill", "Claim", "Pipit");
  await press("Move");
  expect(deeds().slice(0, 1)).toEqual(["Back"]);
  expect(document.activeElement?.textContent).toBe("Now");
  await press("Back");
  expect(document.activeElement?.textContent).toBe("Move");
  await press("Move");
  await press("Archive");
  expect(calls()).toBe(1);
  expect(sent(3)).toEqual({
    bill: { place: "archive" },
    claim: { place: "archive" },
    pipit: { place: "archive" },
  });
  expect(bar()).toBeNull();
  expect(line()).toBe("Moved 3 to Archive");
  await press("Undo");
  expect(calls()).toBe(2);
  expect(sent(3)).toEqual({
    bill: { place: "inbox" },
    claim: { place: "desk" },
    pipit: { place: "inbox" },
  });
  expect(line()).toBe("Moved 3 back");
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

test("they go from Sweep at once, and come back to it with Undo", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  await press("Trash");
  expect(cards()).toEqual(["Pipit"]);
  expect(document.activeElement?.getAttribute("href")).toBe("/threads/home/pipit");
  await press("Undo");
  expect(cards()).toEqual(["Bill", "Tent", "Pipit"]);
  expect(line()).toBe("Moved 2 back to Sweep");
});

test("Undo marks unseen only those that were, if a rule marked them seen at the move", async () => {
  world.archivedIsSeen = true;
  await open("/", [bill({ seen: false }), tent()]);
  await choose("Bill", "Tent");
  await press("Move");
  await press("Archive");
  await press("Undo");
  expect(sent(2)).toEqual({ bill: { place: "inbox", seen: false }, tent: { place: "inbox" } });
  expect(line()).toBe("Moved 2 back to Sweep");
});

test("those that core refused stay, the line says how many and why, and Undo leaves them alone", async () => {
  await open("/", three());
  await choose("Bill", "Tent", "Pipit");
  answers(
    { id: "bill", thread: bill({ place: "archive" }) },
    { id: "tent", problem: "conflict", thread: tent({ lastAt: at(9), arrived: 9 }) },
    { id: "pipit", problem: "notFound" },
  );
  await press("Move");
  await press("Archive");
  expect(line()).toBe("Moved 1 to Archive. 1 stayed, as new mail came in. 1 isn’t there any more");
  await press("Undo");
  expect(line()).toBe("Moved back to Sweep: Bill");
  expect(world.changes.at(-1)).toMatchObject({ id: "bill", place: "inbox" });
  expect(calls()).toBe(2);
  expect(world.changes.filter(({ place }) => place === "inbox")).toHaveLength(1);
});

test("an Undo before core has answered waits, and leaves out what core refused", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  let give: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(MODIFY, async () => {
    await wait;
    return Response.json({
      threads: [
        { id: "bill", thread: bill({ place: "trash" }) },
        { id: "tent", problem: "conflict", thread: tent() },
      ],
    });
  });
  await press("Trash");
  await press("Undo");
  expect(cards()).toEqual(["Bill", "Tent", "Pipit"]);
  expect(calls()).toBe(1);
  await after(() => give?.());
  expect(calls()).toBe(2);
  expect(world.changes.filter(({ place }) => place === "inbox").map(({ id }) => id)).toEqual([
    "bill",
  ]);
  expect(line()).toBe("Moved 1 back to Sweep");
});

test("if core refuses them all, a line says why until it is closed", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  answers(
    { id: "bill", problem: "conflict", thread: bill() },
    { id: "tent", problem: "conflict", thread: tent() },
  );
  await press("Trash");
  expect([line(), problem()]).toEqual([undefined, "2 stayed, as new mail came in"]);
  expect(cards()).toEqual(["Bill", "Tent", "Pipit"]);
});

const fail = () => new Response(null, { status: 503 });

test("without an answer the list comes again, as core may have done some", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  world.next.set(MODIFY, () => {
    world.next.set(MODIFY, () => {
      world.next.set(MODIFY, fail);
      return fail();
    });
    return fail();
  });
  const before = world.paths().filter((path) => path === "/v1/startup").length;
  await press("Trash");
  expect(calls()).toBe(3);
  expect(problem()).toBe("2 may not have changed, as jmail can’t be reached");
  await after(() => vi.advanceTimersByTime(3000));
  await after(settle);
  expect(world.paths().filter((path) => path === "/v1/startup").length).toBeGreaterThan(before);
});

test("what core's rules put elsewhere is said, and can be undone", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  answers(
    { id: "bill", thread: bill({ place: "archive" }) },
    { id: "tent", thread: tent({ place: "now" }) },
  );
  await press("Move");
  await press("Archive");
  expect(line()).toBe("Moved 1 to Archive. 1 went to Now, as your rules say");
  await press("Undo");
  expect(sent(2)).toEqual({ bill: { place: "inbox" }, tent: { place: "inbox" } });
});

test("the flag goes on all, or off if all have it, and only on those without it", async () => {
  await open("/", [bill(on("flagged")), tent(), pipit()]);
  await choose("Bill", "Tent", "Pipit");
  await press("Flag");
  expect(sent(2)).toEqual({ tent: { putOn: ["flagged"] }, pipit: { putOn: ["flagged"] } });
  expect(world.changes).toHaveLength(2);
  expect(line()).toBe("Flagged 2");
  // The user may want to do more with them.
  expect(chosen()).toEqual(["Bill", "Tent", "Pipit"]);
  await press("Unflag");
  expect(line()).toBe("Took the flag off 3");
  await press("Undo");
  expect(line()).toBe("Flagged 3");
});

test("they are marked seen if any is unseen, else unseen, and Undo takes it back", async () => {
  await open("/", three());
  await choose("Bill", "Pipit");
  await press("Mark seen");
  expect(sent(1)).toEqual({ pipit: { seen: true } });
  expect(line()).toBe("Marked as seen: Pipit");
  await press("Undo");
  expect(sent(1)).toEqual({ pipit: { seen: false } });
  expect(line()).toBe("Marked as unseen: Pipit");
  await press("Mark seen");
  await press("Mark unseen");
  expect(sent(2)).toEqual({ bill: { seen: false }, pipit: { seen: false } });
});

test("marking unseen says how many can't be, as they only have sent mail", async () => {
  await open("/", [bill(), tent()], []);
  await choose("Bill", "Tent");
  answers({ id: "bill", thread: bill({ seen: false }) }, { id: "tent", thread: tent() });
  await press("Mark unseen");
  expect(line()).toBe("Marked 1 as unseen. 1 stayed seen, as nobody has written back");
});

test("in Unseen, those that are marked seen leave, and that ends choosing", async () => {
  await open("/everything/unseen", three());
  await choose("Pipit");
  await press("Mark seen");
  expect([cards(), bar()]).toEqual([[], null]);
  expect(line()).toBe("Marked as seen: Pipit");
  await press("Undo");
  expect(cards()).toEqual(["Pipit"]);
  expect(chosen()).toEqual([]);
});

test("a label that some have is mixed, and left alone it changes nothing", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  await press("Label");
  expect(boxes()).toEqual(["Camping", "House –", "Money"]);
  await press("Done");
  expect(world.changes).toEqual([]);
  expect(bar()).toBeTruthy();
  await press("Label");
  await tick("House");
  expect(boxes()[1]).toBe("House ✓");
  await tick("House");
  expect(boxes()[1]).toBe("House");
  await tick("House");
  expect(boxes()[1]).toBe("House –");
  await tick("Money");
  await press("Done");
  expect(sent(2)).toEqual({ bill: { putOn: ["lb_money"] }, tent: { putOn: ["lb_money"] } });
  expect(line()).toBe("Labelled 2 threads: Money");
  expect(chosen()).toEqual(["Bill", "Tent"]);
});

test("a mixed label can be taken off threads that are all full", async () => {
  const many = Array.from({ length: 10 }, (_one, nth) => ({ id: `lb_n${nth}`, name: `N${nth}` }));
  world.labels.set("home", many);
  const ids = many.map(({ id }) => id);
  await open("/", [bill(on(...ids.slice(0, 9))), tent(on(...ids.slice(1)))]);
  await choose("Bill", "Tent");
  await press("Label");
  // Enter only puts on, and there is no room for that.
  const find = screen.getByRole("textbox");
  await after(() => fireEvent.change(find, { target: { value: "N9" } }));
  await after(() => fireEvent.submit(find.closest("form") ?? find));
  expect(boxes()[9]).toBe("N9 –");
  await tick("N0");
  expect(boxes()[0]).toBe("N0");
  // Those that had it have room for it.
  await tick("N0");
  expect(boxes()[0]).toBe("N0 –");
  await tick("N0");
  await press("Done");
  expect(world.changes.map(({ id, takeOff }) => [id, takeOff])).toEqual([["bill", ["lb_n0"]]]);
});

test("the Enter key puts a mixed label on them all, also after it was unticked", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  await press("Label");
  await tick("House");
  await tick("House");
  expect(boxes()).toContain("House");
  const find = screen.getByRole("textbox");
  await after(() => fireEvent.change(find, { target: { value: "House" } }));
  await after(() => fireEvent.submit(find.closest("form") ?? find));
  await press("Done");
  expect(world.changes.map(({ id, putOn }) => [id, putOn])).toEqual([["tent", ["lb_house"]]]);
});

test("each thread gets only its own change of labels, and Undo gives each its own back", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  await press("Label");
  await tick("House");
  await press("Done");
  expect(world.changes.map(({ id, putOn }) => [id, putOn])).toEqual([["tent", ["lb_house"]]]);
  expect(line()).toBe("Labelled 1 thread: House");
  await press("Undo");
  expect(sent(1)).toEqual({ tent: { takeOff: ["lb_house"] } });
  expect(line()).toBe("Taken off 1 thread: House");
});

test("a new label is made first, and then goes on them all", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  await press("Label");
  await after(() => fireEvent.change(screen.getByRole("textbox"), { target: { value: "Garden" } }));
  await press(/^Create/);
  await press("Done");
  const id = world.labels.get("home")?.find(({ name }) => name === "Garden")?.id ?? "";
  expect(id).toMatch(/^lb_/);
  expect(sent(2)).toEqual({ bill: { putOn: [id] }, tent: { putOn: [id] } });
  expect(line()).toBe("Labelled 2 threads: Garden");
  await press("Undo");
  expect(sent(2)).toEqual({ bill: { takeOff: [id] }, tent: { takeOff: [id] } });
});

test("Escape in the labels closes only them", async () => {
  await open("/", three());
  await choose("Bill");
  await press("Label");
  await after(() => fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" }));
  expect(bar()).toBeTruthy();
});

test("Manage labels opens from there, and the chosen stay chosen", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  await press("Label");
  await press("Manage labels");
  expect(screen.getByRole("heading", { name: "Manage labels" })).toBeTruthy();
  await press("Close");
  expect(chosen()).toEqual(["Bill", "Tent"]);
});

test("those of several accounts move with a request each, but labels are of one account", async () => {
  await open("/", [bill()]);
  world.accounts = [...world.accounts, account({ id: "club", name: "Club", threads: [tent()] })];
  await press("Refresh");
  await choose("Bill", "Tent");
  await press("Label");
  expect(problem()).toBe(
    "Each account has labels of its own. Choose threads of only one to label them.",
  );
  await press("Trash");
  const paths = world.paths().filter((path) => path.endsWith("modify"));
  expect(paths.toSorted()).toEqual(["/v1/accounts/club/threads:modify", MODIFY]);
  expect(line()).toBe("Moved 2 to Trash");
});

test("after a refresh the chosen stay chosen, new ones aren't, and those that left don't count", async () => {
  await open("/", three());
  await choose("Bill", "Tent");
  world.accounts = [
    account({
      id: "home",
      name: "Home",
      threads: [thread({ id: "new", subject: "New", lastAt: at(9) }), tent(), pipit()],
    }),
  ];
  await press("Refresh");
  await press("Show 1 new");
  expect(cards()).toEqual(["New", "Tent", "Pipit"]);
  expect(chosen()).toEqual(["Tent"]);
  world.accounts = [account({ id: "home", name: "Home", threads: [bill(), pipit()] })];
  await press("Refresh");
  expect(bar()).toBeNull();
  world.accounts = [account({ id: "home", name: "Home", threads: three() })];
  await press("Refresh");
  expect(chosen()).toEqual([]);
});

/** They are in Desk, as Sweep shows a few at a time, and Now comes whole. */
const lots = (number: number) =>
  Array.from({ length: number }, (_, nth) =>
    thread({
      place: "desk",
      id: `t${nth}`,
      subject: `T${nth}`,
      lastAt: new Date(Date.parse(at(59)) - nth * 1000).toISOString(),
    }),
  );
const note = () => bar()?.querySelector(".quiet")?.textContent;

test("Choose all chooses those that are here, and says so if there are older ones", async () => {
  world.most = 50;
  await open("/waiting/desk", [], lots(60));
  await choose("T3");
  expect(note()).toBeUndefined();
  await press("Choose all");
  expect(chosen()).toHaveLength(50);
  expect(note()).toBe("There are older ones that aren’t chosen.");
  expect(button("Choose all").getAttribute("aria-disabled")).toBe("true");
  await choose("T3");
  expect(chosen()).toHaveLength(49);
  expect(note()).toBeUndefined();
});

test("up to 100 can be chosen, and all go in one request", async () => {
  world.most = 200;
  await open("/waiting/desk", [], lots(120));
  await choose("T110");
  await press("Choose all");
  expect(chosen()).toHaveLength(100);
  expect(chosen()).toContain("T110");
  expect(note()).toBe("You can choose up to 100 at a time.");
  await choose("T115");
  expect(chosen()).toHaveLength(100);
  await press("Trash");
  expect(calls()).toBe(1);
  expect(world.changes).toHaveLength(100);
  expect(line()).toBe("Moved 100 to Trash");
  expect(cards()).toHaveLength(20);
});
