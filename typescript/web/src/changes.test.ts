import { expect, test } from "vitest";
import { type Change, openChanges, type Page, type What } from "./changes";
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
    changes.begin(change);
    return change;
  };
  /** Core did it, or answered something else. */
  const end = (change: Change, now: Partial<Thread>) => {
    change.result = { id: change.at.thread, thread: { ...change.shown, ...now } };
    changes.end(change);
  };
  /** How many there are of a list, and how many are unread, if core said these of it. */
  const count = (list: string, [total, unread]: [number, number], given = page(0, [])) =>
    changes
      .counts("home", [{ list, total, unread }], given)
      .map((one) => [one.total, one.unread])[0];
  return { ...changes, count, begin, end, cannot: changes.end };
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
