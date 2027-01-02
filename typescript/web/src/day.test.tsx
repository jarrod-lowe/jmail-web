import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Account, Thread } from "./core";
import { PickDay } from "./day";
import { dayOf, longDay, momentOf, nextDays, shortDay } from "./days";
import { account, device, message, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** Putting threads off until a day, and what is coming back. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const MODIFY = "/v1/accounts/home/threads:modify";
const HOME = { timeZone: "Pacific/Auckland", dayStartsAt: 7 };
const now = new Date();
const days = nextDays(now, HOME);
const day = (nth: number) => days[nth - 1] ?? "";
const at = (minute: number) => `2026-12-30T00:${String(minute).padStart(2, "0")}:00Z`;
const long = (nth: number) => longDay(day(nth), now, HOME);
const short = (nth: number) => shortDay(day(nth), now, HOME);
const NEXT = { next: { id: "now" } };
const timer = (nth: number, more = {}) => ({
  timer: { at: momentOf(day(nth), HOME), by: "you", values: NEXT, ...more },
});

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  world = services();
});
afterEach(cleanup);

const after = (what: () => unknown) =>
  act(async () => {
    what();
    await new Promise((done) => {
      setTimeout(done, 20);
    });
  });

async function open(
  path: string,
  elsewhere: Thread[],
  sweep: Thread[] = [],
  more: Account[] = [],
): Promise<void> {
  world.accounts = [account({ id: "home", name: "Home", threads: sweep }), ...more];
  world.elsewhere.set("home", elsewhere);
  for (const one of [...sweep, ...elsewhere]) {
    world.reads.set(one.id, { thread: one, messages: [message()], more: false });
  }
  const phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}

const bike = (more: Partial<Thread> = {}) =>
  thread({ id: "bike", subject: "Bike", lastAt: at(9), place: "now", ...more });
const gate = (more: Partial<Thread> = {}) =>
  thread({ id: "gate", subject: "Gate", lastAt: at(5), place: "day", ...timer(2), ...more });
const hall = (more: Partial<Thread> = {}) =>
  thread({ id: "hall", subject: "Hall", lastAt: at(7), place: "day", ...timer(9), ...more });

const press = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("button", { name })));
const follow = (name: RegExp) => after(() => fireEvent.click(screen.getByRole("link", { name })));
async function put(subject: string, nth: number): Promise<void> {
  await press(`Move: ${subject}`);
  await press(/^Later/);
  await press(long(nth));
}
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const alert = () => screen.queryByRole("alert")?.textContent;
const sent = () => world.changes.at(-1);
const cardsIn = (list: Element | null | undefined) =>
  [...(list?.querySelectorAll(".subject bdi") ?? [])].map((one) => one.textContent);
/** The days in "Later", with the threads under each. */
const groups = () =>
  [...document.querySelectorAll("main .day")].map((one) => [
    one.textContent,
    ...cardsIn(one.nextElementSibling),
  ]);

const offer = (id: string, minute: number) =>
  thread({
    id,
    subject: id,
    lastAt: at(minute),
    senderKind: "bulk",
    people: [{ kind: "email", value: "deals@shop.example", name: "Shop" }],
  });

/** What the cards say of their place. */
const where = () => [...document.querySelectorAll(".where")].map((one) => one.textContent);

test("a thread is put off with one press on a day, and Undo brings it back", async () => {
  await open("/now", [bike()]);
  await press("Move: Bike");
  await press("Later");
  const dialog = screen.getByRole("dialog", { name: "Which day?" });
  expect(dialog.textContent).toMatch(/Its time comes at 7.(am|AM) that day\./);
  expect(within(dialog).queryByRole("button", { name: longDay(dayOf(now, HOME), now, HOME) })).toBe(
    null,
  );
  expect(within(within(dialog).getByRole("group")).getAllByRole("button")).toHaveLength(13);
  expect(document.activeElement?.getAttribute("aria-label")).toBe(long(1));
  await press(long(6));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent()).toMatchObject({
    id: "bike",
    place: "day",
    timer: { at: momentOf(day(6), HOME), values: NEXT },
  });
  expect(cardsIn(document.querySelector("main"))).toEqual([]);
  expect(line()).toContain(`Put off until ${long(6)}`);
  await press("Undo");
  expect(sent()).toMatchObject({ id: "bike", place: "now" });
  expect(sent()).not.toHaveProperty("timer");
  expect(line()).toContain("Moved back to Now");
  expect(cardsIn(document.querySelector("main"))).toEqual(["Bike"]);
});

test("closing the dialog changes nothing, and the focus is on the thread", async () => {
  await open("/now", [bike()]);
  await press("Move: Bike");
  await press("Later");
  await press("Close");
  expect([world.changes, line()]).toEqual([[], undefined]);
  expect(cardsIn(document.activeElement)).toEqual(["Bike"]);
});

test("a later day is checked by the app, as not every browser keeps to the limits", async () => {
  await open("/now", [bike()]);
  await press("Move: Bike");
  await press("Later");
  const field = screen.getByLabelText<HTMLInputElement>("Or a later day");
  expect(field.min).toBe(day(1));
  const set = async (value: string) => {
    fireEvent.change(field, { target: { value } });
    await press("Set");
    return [...document.querySelectorAll("dialog .wrong")].map((one) => one.textContent)[0];
  };
  expect(await set("")).toBe("Choose a day first.");
  expect(await set("2026-01-01")).toBe("Choose tomorrow or a later day.");
  expect(await set("2099-01-01")).toMatch(/^Choose a day up to /);
  expect(world.changes).toEqual([]);
  await set("2027-09-26" > day(13) ? "2027-09-26" : day(13));
  expect(sent()).toMatchObject({ place: "day" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("what is coming back is in groups by day, the soonest first, whatever page it is on", async () => {
  world.most = 1;
  await open("/waiting/later", [
    hall(),
    gate(),
    thread({ id: "none", subject: "None", lastAt: at(9), place: "day" }),
    thread({
      id: "late",
      subject: "Late",
      lastAt: at(1),
      place: "day",
      timer: { at: new Date(now.getTime() - 60_000).toISOString(), by: "you", values: {} },
    }),
  ]);
  const all = [
    ["Today", "Late"],
    [long(2), "Gate"],
    [long(9), "Hall"],
    ["No day", "None"],
  ];
  expect(groups()).toEqual(all);
  expect(screen.queryByRole("button", { name: /older/i })).toBeNull();
  await follow(/^Now/);
  await follow(/^Waiting/);
  expect(groups()).toEqual(all);
});

test("the tab's number leaves out what is coming back, and its own part has it", async () => {
  await open("/waiting/later", [hall(), gate(), bike({ place: "desk" })]);
  expect(screen.getByRole("link", { name: /^Waiting/ }).textContent).toBe("Waiting 1 conversation");
  expect(screen.getByRole("link", { name: /^Later/ }).textContent).toBe("Later 2 conversations");
});

test("another day moves a thread to its group at once, and Undo puts the old one back", async () => {
  await open("/waiting/later", [hall(), gate()]);
  await press("Move: Gate");
  const button = screen.getByRole("button", { name: /^Later/ });
  expect([button.textContent, button.getAttribute("aria-disabled")]).toEqual([
    `Later${short(2)}`,
    "false",
  ]);
  await press(/^Later/);
  expect(screen.getByRole("button", { pressed: true }).getAttribute("aria-label")).toBe(long(2));
  await press(long(9));
  expect(groups()).toEqual([[long(9), "Hall", "Gate"]]);
  await press("Undo");
  expect(sent()).toMatchObject({ place: "day", timer: { at: momentOf(day(2), HOME) } });
  expect(line()).toContain(`Put off until ${long(2)} again`);
  expect(groups()).toEqual([
    [long(2), "Gate"],
    [long(9), "Hall"],
  ]);
});

test("Undo of any move puts back the timer, also one that a rule set", async () => {
  const values = { what: "bins", next: { id: "archive" } };
  await open("/now", [bike(timer(3, { by: "a-rule", values }))]);
  await press("Move: Bike");
  await press("Desk");
  expect(sent()).not.toHaveProperty("timer");
  await press("Undo");
  expect(sent()).toMatchObject({ place: "now", timer: { at: momentOf(day(3), HOME), values } });
});

test("Undo is there for the same day too, as a rule may have meant something else by it", async () => {
  const values = { next: { id: "archive" } };
  await open("/waiting/later", [gate(timer(2, { by: "a-rule", values }))]);
  await put("Gate", 2);
  expect(sent()).toMatchObject({ place: "day", timer: { values: NEXT } });
  await press("Undo");
  expect(sent()).toMatchObject({ place: "day", timer: { at: momentOf(day(2), HOME), values } });
});

test("a thread with no day can get one, and lose it again, but not be moved back once it left", async () => {
  const none = thread({ id: "none", subject: "None", place: "day" });
  await open("/waiting/later", [none]);
  await put("None", 4);
  expect(groups()).toEqual([[long(4), "None"]]);
  await press("Undo");
  expect(sent()).toMatchObject({ clearTimer: true });
  expect(sent()).not.toHaveProperty("place");
  expect(groups()).toEqual([["No day", "None"]]);
  await press("Move: None");
  await press("Now");
  expect(line()).toContain("Moved to Now");
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

test("an open thread says its day, and another takes it back to the list", async () => {
  await open("/waiting/later", [gate()]);
  await follow(/Gate/);
  expect(screen.getByRole("button", { name: /^Later/ }).textContent).toBe(`Later${short(2)}`);
  await press(/^Later/);
  await press(long(5));
  expect(groups()).toEqual([[long(5), "Gate"]]);
  expect(line()).toContain(`Put off until ${long(5)}`);
});

test("outside its own list, a thread in Later says its day, or only where it is", async () => {
  await open("/everything", [gate(), thread({ id: "none", subject: "None", place: "day" })]);
  expect(where()).toEqual(["In Later", `Coming back ${short(2)}`]);
});

test("chosen threads are put off together, each from where it was", async () => {
  await open("/everything", [bike(), gate(), hall({ place: "desk" })]);
  for (const one of ["Bike", "Gate", "Hall"]) {
    await press(`Choose: ${one}`);
  }
  await press("Move");
  await press("Later");
  expect(screen.getByRole("dialog").textContent).toContain("Their time comes at 7");
  await press(long(3));
  expect(line()).toBe(`Put off 3 until ${long(3)}`);
  expect(world.changes.map(({ id, place }) => [id, place])).toEqual([
    ["bike", "day"],
    ["hall", "day"],
    ["gate", "day"],
  ]);
  expect(where()).toEqual(Array(3).fill(`Coming back ${short(3)}`));
  await press("Undo");
  expect(line()).toBe("Moved 3 back");
  expect(where()).toEqual(["In Now", "In Desk", `Coming back ${short(2)}`]);
});

test("each account has its own time zone and hour", async () => {
  const club = {
    ...account({ id: "club", name: "Club" }),
    timeZone: "Europe/London",
    dayStartsAt: 9,
  };
  world.elsewhere.set("club", [thread({ id: "roster", subject: "Roster", place: "now" })]);
  await open("/now", [bike()], [], [club]);
  await press("Choose: Bike");
  await press("Choose: Roster");
  await press("Move");
  await press("Later");
  expect(screen.getByRole("dialog").textContent).toContain("Their time comes that day.");
  await press(long(6));
  expect(world.changes.map(({ id, timer: set }) => [id, set?.at])).toEqual([
    ["bike", momentOf(day(6), HOME)],
    ["roster", momentOf(day(6), { timeZone: "Europe/London", dayStartsAt: 9 })],
  ]);
});

test("a day that has begun in one of the accounts can't be chosen", async () => {
  const picked: string[] = [];
  const west = { timeZone: "Pacific/Pago_Pago", dayStartsAt: 7 };
  // It is always a day or two later there.
  const east = { timeZone: "Pacific/Kiritimati", dayStartsAt: 7 };
  render(
    <PickDay
      threads={[bike(), gate()]}
      zones={[west, east]}
      onPick={(one) => picked.push(one)}
      onClose={() => undefined}
    />,
  );
  const [first = "", , , fourth = ""] = nextDays(now, west);
  await press(longDay(first, now, west));
  expect([picked, alert()]).toEqual([[], "Choose tomorrow or a later day."]);
  await press(longDay(fourth, now, west));
  expect(picked).toEqual([fourth]);
});

test("a day that has begun since the dialog opened can't be chosen", async () => {
  const picked: string[] = [];
  vi.useFakeTimers({ toFake: ["Date"], now });
  try {
    render(
      <PickDay
        threads={[bike()]}
        zones={[HOME]}
        onPick={(one) => picked.push(one)}
        onClose={() => undefined}
      />,
    );
    vi.setSystemTime(momentOf(day(1), HOME));
    await press(long(1));
    expect([picked, alert()]).toEqual([[], "Choose tomorrow or a later day."]);
    await press(long(2));
    expect(picked).toEqual([day(2)]);
  } finally {
    vi.useRealTimers();
  }
});

test("if core can't be reached, the thread stays and a line says so", async () => {
  await open("/now", [bike()]);
  world.next.set(MODIFY, () => new Response(null, { status: 404 }));
  await put("Bike", 2);
  expect([alert(), cardsIn(document.querySelector("main"))]).toEqual([
    "Couldn’t move this: Bike",
    ["Bike"],
  ]);
});

test("a folded card puts all its threads off together", async () => {
  await open("/", [], [offer("one", 3), offer("two", 2)]);
  await press("Move all 2 from Shop");
  await press("Later");
  expect(screen.getByRole("dialog").textContent).toContain("Their time comes at 7");
  await press(long(1));
  expect(line()).toBe(`Put off 2 until ${long(1)}`);
  expect(world.changes.map(({ place }) => place)).toEqual(["day", "day"]);
});

/** A thread that a rule moved from "Later" to Now. */
const back = (id: string, minute: number, ago: number, more: Partial<Thread> = {}) =>
  thread({
    id,
    subject: id,
    lastAt: at(minute),
    place: "now",
    labels: [
      {
        id: "now",
        by: "its-time",
        from: "day",
        at: new Date(now.getTime() - ago * 86_400_000).toISOString(),
      },
    ],
    ...more,
  });

test("what came back is on top of Now, whatever page it is on, and stays after another list", async () => {
  world.most = 1;
  await open("/now", [bike(), back("Trailer", 1, 0), back("Booster", 2, 3)]);
  const all = [
    ["Back today", "Trailer"],
    ["Came back earlier", "Booster"],
    ["The rest", "Bike"],
  ];
  expect(groups()).toEqual(all);
  expect(screen.queryByRole("button", { name: /older/i })).toBeNull();
  await follow(/^Waiting/);
  const before = world.paths().length;
  const list = "/v1/accounts/home/threads";
  world.next.set(list, () => new Promise<Response>(() => undefined));
  await follow(/^Now/);
  // They show from what there is, while core is asked again.
  expect(world.paths().slice(before)).toContain(list);
  expect(groups()).toEqual(all);
});

test("Now has no headings if nothing came back, and the last that did takes them along", async () => {
  await open("/now", [bike(), back("Trailer", 1, 0)]);
  expect(groups().map(([name]) => name)).toEqual(["Back today", "The rest"]);
  await press("Move: Trailer");
  await press("Desk");
  expect(groups()).toEqual([]);
  expect(cardsIn(document.querySelector("main"))).toEqual(["Bike"]);
});

test("a thread that a person moves to Now isn't back, also before core answers", async () => {
  const labels = [{ id: "day", by: "a-rule", from: "day", at: now.toISOString() }];
  await open("/waiting/later", [gate({ labels })]);
  await press("Move: Gate");
  let answer: (() => void) | undefined;
  world.next.set(
    MODIFY,
    () =>
      new Promise<Response>((done) => {
        answer = () => done(new Response(null, { status: 404 }));
      }),
  );
  await press("Now");
  await follow(/^Now/);
  expect(cardsIn(document.querySelector("main"))).toEqual(["Gate"]);
  expect(groups()).toEqual([]);
  await after(() => answer?.());
});

test("with several accounts, each has its own groups under its name", async () => {
  const club = account({ id: "club", name: "Club" });
  world.elsewhere.set("club", [back("Roster", 1, 0)]);
  await open("/now", [bike()], [], [club]);
  const region = screen.getByRole("region", { name: /^Club/ });
  expect(within(region).getByRole("heading", { level: 3 }).textContent).toBe("Back today");
  expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
});
