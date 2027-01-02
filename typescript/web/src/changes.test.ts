import { expect, test } from "vitest";
import {
  type Change,
  hasWayBack,
  isAsAsked,
  type Mark,
  openChanges,
  opposite,
  type Page,
  reversed,
  toSend,
  type What,
} from "./changes";
import type { Thread } from "./core";
import { thread } from "./fakes";

const at = (id: string, account = "home") => ({ account, thread: id });
const T = (id: string, minute: number, changes: Partial<Thread> = {}) =>
  thread({ id, lastAt: `2026-12-30T00:${String(minute).padStart(2, "0")}:00Z`, ...changes });
const page = (asked: number, threads: Thread[], more = false): Page => ({ threads, more, asked });
const ids = ({ threads }: { threads: Thread[] }) => threads.map(({ id }) => id);

function open() {
  const changes = openChanges();
  const begin = (shown: Thread, what: What): Change => {
    const change: Change = { at: at(shown.id), what, shown };
    changes.begin([change]);
    return change;
  };
  /** Core did it, or answered something else. */
  const end = (change: Change, now: Partial<Thread>) => {
    change.result = { id: change.at.thread, thread: { ...change.shown, ...now } };
    changes.end([change]);
  };
  /** How many there are of a list, and how many are unread, if core said these of it. */
  const count = (list: string, [total, unread]: [number, number], given = page(0, [])) =>
    changes
      .counts("home", [{ list, total, unread }], given)
      .map((one) => [one.total, one.unread])[0];
  return { ...changes, count, begin, end, cannot: (change: Change) => changes.end([change]) };
}

test("a moved thread leaves its list at once, and joins the other in its place by time", () => {
  const { begin, end, list, count } = open();
  const one = T("one", 5, { unread: true });
  const sweep = page(0, [T("new", 9), one]);
  const desk = page(0, [T("a", 7, { place: "desk" }), T("b", 3, { place: "desk" })]);
  const look = () => [
    ids(list("home", "inbox", sweep)),
    ids(list("home", "desk", desk)),
    count("inbox", [2, 1]),
    count("desk", [2, 0]),
    count("unread", [1, 1]),
  ];
  const moved = [["new"], ["a", "one", "b"], [1, 0], [3, 1], [1, 1]];
  const change = begin(one, { place: "desk" });
  expect(look()).toEqual(moved);
  end(change, { place: "desk" });
  expect(look()).toEqual(moved);
  // It is another account's list.
  expect(ids(list("club", "desk", desk))).toEqual(["a", "b"]);
});

test("a change that core couldn't be asked for leaves everything as it was", () => {
  const { begin, cannot, list } = open();
  const sweep = page(0, [T("one", 5)]);
  const change = begin(T("one", 5), { place: "desk" });
  cannot(change);
  expect(ids(list("home", "inbox", sweep))).toEqual(["one"]);
  expect(ids(list("home", "desk", page(0, [])))).toEqual([]);
});

test("the place that core answers with counts, and not the one asked for", () => {
  const { begin, end, list } = open();
  end(begin(T("one", 5), { place: "desk" }), { place: "now", lastAt: "2026-12-30T00:08:00Z" });
  expect(ids(list("home", "desk", page(0, [])))).toEqual([]);
  expect(ids(list("home", "now", page(0, [T("a", 7, { place: "now" })])))).toEqual(["one", "a"]);
});

test("a list from before the answer is corrected, and one from after it is believed", () => {
  const { begin, end, list, tick } = open();
  const one = T("one", 5);
  const early = tick();
  const change = begin(one, { place: "desk" });
  const during = tick();
  end(change, { place: "desk" });
  const late = tick();
  expect(
    [early, during, late].map((asked) => ids(list("home", "inbox", page(asked, [one])))),
  ).toEqual([[], [], ["one"]]);
  expect([early, during, late].map((asked) => ids(list("home", "desk", page(asked, []))))).toEqual([
    ["one"],
    ["one"],
    [],
  ]);
});

test("a message that came in later than the answer brings the thread back", () => {
  const { begin, end, list } = open();
  end(begin(T("one", 5), { place: "archive" }), { place: "archive" });
  expect(ids(list("home", "inbox", page(0, [T("one", 6)])))).toEqual(["one"]);
});

test("quick moves of one thread show the last, whatever is answered of the first", () => {
  const { begin, end, list } = open();
  const one = T("one", 5);
  const where = () =>
    ["inbox", "desk", "think"].filter((id) => ids(list("home", id, page(0, []))).length > 0);
  const first = begin(one, { place: "desk" });
  const second = begin({ ...one, place: "desk" }, { place: "think" });
  expect(where()).toEqual(["think"]);
  end(first, { place: "desk" });
  expect(where()).toEqual(["think"]);
  end(second, { place: "think" });
  expect(where()).toEqual(["think"]);
});

test("a thread that is older than the page isn't put on it", () => {
  const { begin, list } = open();
  begin(T("one", 1), { place: "desk" });
  const threads = [T("a", 7, { place: "desk" }), T("b", 3, { place: "desk" })];
  expect(ids(list("home", "desk", page(0, threads, true)))).toEqual(["a", "b"]);
  expect(ids(list("home", "desk", page(0, threads)))).toEqual(["a", "b", "one"]);
});

test("what is unread is kept to, in the lists that core works out", () => {
  const { begin, list } = open();
  const one = T("one", 5, { unread: true });
  const held = page(0, [one]);
  const change = begin(one, { read: true });
  expect(ids(list("home", "unread", held))).toEqual([]);
  expect(list("home", "all", held).threads.map(({ unread }) => unread)).toEqual([false]);
  begin({ ...one, unread: false }, { place: "trash" });
  expect(ids(list("home", "all", held))).toEqual([]);
  expect(change.shown.unread).toBe(true);
});

test("the counts have a thread as it was before its first change out, and as it is now in", () => {
  const { begin, end, cannot, count } = open();
  const one = T("one", 5, { unread: true });
  const look = () => [count("inbox", [9, 3]), count("now", [4, 0]), count("unread", [5, 5])];
  // Core couldn't be asked for the first, so it is still unread.
  const read = begin(one, { read: true });
  const move = begin({ ...one, unread: false }, { place: "now" });
  expect(look()).toEqual([
    [8, 2],
    [5, 0],
    [4, 4],
  ]);
  cannot(read);
  end(move, { unread: true, place: "now" });
  expect(look()).toEqual([
    [8, 2],
    [5, 1],
    [5, 5],
  ]);
});

test("counts that were asked for after a change have it, and other accounts' never do", () => {
  const { begin, end, counts, count, tick } = open();
  end(begin(T("one", 5, { place: "desk", unread: true }), { place: "now" }), { place: "now" });
  expect(count("desk", [2, 1])).toEqual([1, 0]);
  expect(count("desk", [1, 0], page(tick(), []))).toEqual([1, 0]);
  const desk = [{ list: "desk", total: 2, unread: 1 }];
  expect(counts("club", desk, page(0, []))).toEqual(desk);
});

test("a thread that came with the counts is counted out as it was then", () => {
  const { begin, end, count, guessed } = open();
  const old = T("one", 5);
  const given = page(0, [old, T("two", 4, { unread: true })]);
  expect(guessed("home", given)).toBe(false);
  // The user opened it after a new message had come in.
  end(begin(T("one", 9, { unread: true }), { read: true }), { unread: false });
  expect(count("inbox", [2, 1], given)).toEqual([2, 1]);
  expect([
    guessed("home", given),
    guessed("home", page(0, [])),
    guessed("club", page(0, [])),
  ]).toEqual([false, true, false]);
});

test("it isn't quiet if a change was on its way at any time since", () => {
  const { begin, cannot, quietSince, tick } = open();
  const early = tick();
  expect(quietSince(early)).toBe(true);
  const change = begin(T("one", 5), { place: "desk" });
  const during = tick();
  expect([early, during].map(quietSince)).toEqual([false, false]);
  cannot(change);
  expect([early, during, tick()].map(quietSince)).toEqual([false, false, true]);
});

test("a thread that is as old as a page that was loaded later is put there", () => {
  const { begin, list } = open();
  begin(T("one", 2), { place: "desk" });
  const first = [T("a", 7, { place: "desk" }), T("b", 5, { place: "desk" })];
  const second = [T("c", 1, { place: "desk" })];
  expect(ids(list("home", "desk", page(0, first, true)))).toEqual(["a", "b"]);
  expect(ids(list("home", "desk", page(0, [...first, ...second], true)))).toEqual([
    "a",
    "b",
    "one",
    "c",
  ]);
});

const labelled = (...on: string[]) =>
  on.map((id) => ({ id, by: "you", at: "2026-12-30T00:15:00Z" }));

test("a label shows at once, and the thread joins and leaves the lists of its labels", () => {
  const { begin, end, thread: as, list } = open();
  const one = T("one", 5, { labels: labelled("inbox", "lb_a") });
  const change = begin(one, { putOn: ["flagged", "lb_b"], takeOff: ["lb_a"] });
  const on = () => as(at("one"), one, 0).labels.map(({ id }) => id);
  const look = () =>
    ["flagged", "lb_a", "lb_b"].map((id) =>
      ids(list("home", id, page(0, id === "lb_a" ? [one] : []))),
    );
  expect(on()).toEqual(["inbox", "flagged", "lb_b"]);
  expect(look()).toEqual([["one"], [], ["one"]]);
  // A rule of the user's may have done more.
  end(change, { labels: labelled("flagged", "inbox", "lb_c") });
  expect(on()).toEqual(["flagged", "inbox", "lb_c"]);
  expect(look()).toEqual([["one"], [], []]);
});

test("a label that is on already isn't there twice", () => {
  const { begin, thread: as } = open();
  const one = T("one", 5, { labels: labelled("lb_a") });
  begin(one, { putOn: ["lb_a"] });
  expect(as(at("one"), one, 0).labels).toEqual(one.labels);
});

test("many threads change together", () => {
  const changes = openChanges();
  const threads = [T("one", 5), T("two", 4)];
  const all = threads.map((shown) => ({ at: at(shown.id), what: { place: "desk" }, shown }));
  changes.begin(all);
  expect(ids(changes.list("home", "desk", page(0, [])))).toEqual(["one", "two"]);
  expect(ids(changes.list("home", "inbox", page(0, threads)))).toEqual([]);
  changes.end(all);
  expect(ids(changes.list("home", "inbox", page(0, threads)))).toEqual(["one", "two"]);
});

test("a change goes to core with nothing in it that says nothing", () => {
  const shown = T("one", 5, { arrived: 3 });
  const send = (what: What) => toSend({ at: at("one"), what, shown }, shown);
  expect(send({ read: false })).toEqual({ id: "one", read: false, arrived: 3 });
  expect(send({ putOn: ["lb_a"], takeOff: [] })).toEqual({
    id: "one",
    putOn: ["lb_a"],
    arrived: 3,
  });
});

test("a moved thread doesn't keep how it came to the place before, and its other labels stay", () => {
  const { begin, thread: as } = openChanges();
  const one = T("one", 5, { place: "inbox", labels: labelled("inbox", "lb_a") });
  const on = () => as(at("one"), one, 0).labels.map(({ id }) => id);
  begin([{ at: at("one"), what: { place: "inbox", read: true }, shown: one }]);
  expect(on()).toEqual(["inbox", "lb_a"]);
  begin([{ at: at("one"), what: { place: "desk" }, shown: one }]);
  expect(on()).toEqual(["lb_a"]);
});

test("what undoes a change of labels is the other way round", () => {
  expect(opposite({ putOn: ["lb_a"], takeOff: ["lb_b"] })).toEqual({
    putOn: ["lb_b"],
    takeOff: ["lb_a"],
  });
});

const mark = (id: string, more: Partial<Mark> = {}): Mark => ({
  id,
  read: true,
  asked: 0,
  arrived: 1,
  ...more,
});
const only = (read: boolean, unread: boolean, ...messages: string[]): What => ({
  read,
  only: { messages, unread },
});

test("a mark on single messages counts for them, and for the thread as it says", () => {
  const { begin, end, tick, unread, thread: now } = open();
  const one = T("one", 5);
  const both = [mark("b"), mark("a")];
  const left = () => [[...unread(at("one"), both)], now(at("one"), one, 0).unread];
  const first = begin(one, only(false, true, "a"));
  expect(left()).toEqual([["a"], true]);
  const second = begin(one, only(true, false, "a"));
  expect(left()).toEqual([[], false]);
  end(first, { unread: true });
  expect(left()).toEqual([[], false]);
  end(second, { unread: false });
  expect(left()).toEqual([[], false]);
  // What core is asked for after that counts.
  const later = tick();
  expect([...unread(at("one"), [mark("a", { read: false, asked: later })])]).toEqual(["a"]);
  expect([...unread(at("other"), [mark("a", { read: false })])]).toEqual(["a"]);
});

test("a mark that core refused counts for nothing", () => {
  const { begin, cannot, unread } = open();
  cannot(begin(T("one", 5), only(false, true, "a")));
  const refused = begin(T("one", 5), { place: "trash", read: false });
  refused.result = { id: "one", thread: T("one", 5), problem: "conflict" };
  expect([...unread(at("one"), [mark("a")])]).toEqual(["a"]);
  cannot(refused);
  expect([...unread(at("one"), [mark("a")])]).toEqual([]);
});

test("marking a thread read is for the messages that the user had, and unread for the newest", () => {
  const { begin, unread } = open();
  const came = [
    mark("late", { read: false, arrived: 3 }),
    mark("b", { read: false, arrived: 2 }),
    mark("a", { read: false }),
  ];
  begin(T("one", 5, { arrived: 2 }), { read: true });
  expect([...unread(at("one"), came)]).toEqual(["late"]);
  begin(T("one", 5, { arrived: 3 }), { read: true });
  expect([...unread(at("one"), came)]).toEqual([]);
  begin(T("one", 5, { arrived: 3 }), { read: false });
  expect([...unread(at("one"), came)]).toEqual(["late"]);
});

const MONDAY = { at: "2027-01-03T18:00:00.000Z", by: "you", values: { next: { id: "now" } } };
const FRIDAY = { at: "2027-01-07T18:00:00.000Z", by: "a-rule", values: { what: "bins" } };
/** What is sent to take a timer back, which says nothing of who set it. */
const again = ({ at: moment, values }: typeof MONDAY | typeof FRIDAY) => ({ at: moment, values });

test("a thread that is put off has the timer at once, and any move takes it away", () => {
  const { begin, list } = open();
  const day = (given: Thread) => list("home", "day", page(0, [given])).threads[0]?.timer;
  const one = T("one", 5, { place: "day", timer: FRIDAY });
  expect(day(one)).toEqual(FRIDAY);
  begin(one, { read: true });
  begin(one, { place: "day" });
  expect(day(one)).toEqual(FRIDAY);
  begin(one, { place: "day", timer: again(MONDAY) });
  expect(day(one)).toEqual(MONDAY);
  begin(one, { clearTimer: true });
  expect(day(one)).toBeUndefined();
  const two = T("two", 5, { timer: FRIDAY });
  begin(two, { place: "desk" });
  expect(list("home", "desk", page(0, [])).threads.map(({ timer }) => timer)).toEqual([undefined]);
});

test.each<[string, Partial<Thread>, What, What]>([
  [
    "a move of a thread with a timer",
    { place: "now", timer: FRIDAY },
    { place: "desk" },
    { place: "now", timer: again(FRIDAY) },
  ],
  [
    "putting off one without",
    { place: "now" },
    { place: "day", timer: again(MONDAY) },
    { place: "now" },
  ],
  [
    "another day",
    { place: "day", timer: FRIDAY },
    { place: "day", timer: again(MONDAY) },
    { place: "day", timer: again(FRIDAY) },
  ],
  // Core refuses a move to `day` without a timer, also of a thread that is there.
  [
    "the first day of one that had none",
    { place: "day" },
    { place: "day", timer: again(MONDAY) },
    { clearTimer: true },
  ],
  ["marking one read", { place: "day", timer: FRIDAY }, { read: true }, { read: false }],
])("what takes back %s", (_, shown, what, back) => {
  const { putOn, takeOff, ...rest } = reversed({ at: at("one"), what, shown: T("one", 5, shown) });
  expect([rest, putOn, takeOff]).toEqual([back, [], []]);
});

test("a thread that waits for no day can't be moved back there", () => {
  const from = (place: string, to: string, timer?: typeof FRIDAY) =>
    hasWayBack({ what: { place: to }, shown: T("one", 5, { place, ...(timer && { timer }) }) });
  expect([from("day", "now"), from("day", "now", FRIDAY)]).toEqual([false, true]);
  expect([from("day", "day"), from("now", "day")]).toEqual([true, true]);
});

test("a day counts as set if core has the same moment, however it is written", () => {
  const change = (what: What, timer?: typeof MONDAY): Change => ({
    at: at("one"),
    what,
    shown: T("one", 5),
    result: { id: "one", thread: T("one", 5, { place: "day", ...(timer && { timer }) }) },
  });
  const what = { place: "day", timer: again(MONDAY) };
  expect(isAsAsked(change(what, { ...MONDAY, at: "2027-01-03T18:00:00Z" }))).toBe(true);
  expect(isAsAsked(change(what, { ...MONDAY, at: FRIDAY.at }))).toBe(false);
  expect(isAsAsked(change(what))).toBe(false);
  expect(isAsAsked(change({ clearTimer: true }))).toBe(true);
  expect(isAsAsked(change({ clearTimer: true }, MONDAY))).toBe(false);
});
