import { expect, test } from "vitest";
import { openBatches } from "./batches";
import type { Thread } from "./core";
import { thread } from "./fakes";

const at = (minute: number) => new Date(Date.parse("2026-12-30T00:00:00Z") + minute * 60_000);
/** A thread of this minute. `arrived` is the same number, unless more came in. */
const T = (minute: number, changes: Partial<Thread> = {}) =>
  thread({ id: `t${minute}`, lastAt: at(minute).toISOString(), arrived: minute, ...changes });
/** The newest is first. */
const range = (newest: number, oldest: number) =>
  Array.from({ length: newest - oldest + 1 }, (_, nth) => T(newest - nth));

function open() {
  const batches = openBatches();
  /** What shows, if core has given these, and the rest of `total` is on older pages. */
  const show = (threads: Thread[], total = threads.length, given = threads, mayTurn = true) => {
    const more = total > threads.length;
    return batches.settle("home", { threads, given: { threads: given, more }, total }, mayTurn);
  };
  const ids = (...args: Parameters<typeof show>) => show(...args).threads.map(({ id }) => id);
  return { ...batches, show, ids };
}
const idsOf = (threads: Thread[]) => threads.map(({ id }) => id);

test.each([
  [1, [1]],
  [13, [13]],
  [14, [7, 7]],
  [27, [9, 9, 9]],
  [40, [10, 10, 10, 10]],
])("%i threads come in batches of %j", (number, sizes) => {
  const { show } = open();
  let threads = range(number, 1);
  const found: number[] = [];
  while (threads.length > 0) {
    const { threads: shown, batch } = show(threads);
    expect(batch).toMatchObject({
      size: shown.length,
      kind: found.length === 0 ? "first" : "next",
    });
    found.push(shown.length);
    threads = threads.filter((one) => !shown.includes(one));
    expect(batch.next).toBe(sizes[found.length] ?? 0);
  }
  expect(found).toEqual(sizes);
  expect(show([])).toMatchObject({ threads: [], batch: { waits: false, next: 0, added: 0 } });
});

test("asking again changes nothing", () => {
  const { show } = open();
  const threads = range(20, 1);
  const first = show(threads);
  expect(show(threads)).toEqual(first);
});

test("the batch stays the same as its threads leave, and the next comes after the last", () => {
  const { show, ids } = open();
  const threads = range(20, 1);
  const first = show(threads);
  expect(ids(threads.slice(3))).toEqual(idsOf(threads.slice(3, 10)));
  const second = show(threads.slice(10));
  expect(second.threads).toEqual(threads.slice(10));
  expect(second.batch.nth).toBeGreaterThan(first.batch.nth);
});

test("a thread that comes back unchanged is in the batch again, and with new mail it is new", () => {
  const { show, ids } = open();
  const threads = range(4, 1);
  show(threads);
  ids(threads.slice(1));
  expect(ids(threads)).toEqual(["t4", "t3", "t2", "t1"]);
  ids(threads.slice(1));
  const back = [T(4, { arrived: 9, lastAt: at(9).toISOString() }), ...threads.slice(1)];
  expect(show(back)).toMatchObject({ batch: { added: 1 } });
  expect(ids(back)).toEqual(["t3", "t2", "t1"]);
});

test("a thread that the user moved and core left there is in the batch, also with new mail", () => {
  const { show, ids, stayed } = open();
  const threads = range(4, 1);
  show(threads);
  ids(threads.slice(1));
  const back = T(4, { arrived: 9, lastAt: at(9).toISOString() });
  stayed("home", back);
  expect(show([back, ...threads.slice(1)])).toMatchObject({
    threads: [{ id: "t4" }, {}, {}, {}],
    batch: { added: 0 },
  });
});

test("new mail in a thread of the batch leaves it there", () => {
  const { show } = open();
  show(range(3, 1));
  const now = show([T(1, { arrived: 9, lastAt: at(9).toISOString() }), T(3), T(2)]);
  expect(idsOf(now.threads)).toEqual(["t1", "t3", "t2"]);
  expect(now.batch.added).toBe(0);
});

test("new mail waits until it is asked for, and comes first in the next batch otherwise", () => {
  const { show, ids, showNew } = open();
  const threads = range(3, 1);
  show(threads);
  const more = [T(5), T(4), ...threads];
  expect(show(more)).toMatchObject({ threads, batch: { added: 2, next: 2 } });
  showNew("home");
  expect(show(more)).toMatchObject({ threads: more, batch: { added: 0, next: 0 } });
  const last = [T(7), T(6), ...more];
  expect(show(last).batch.added).toBe(2);
  expect(ids(last.slice(0, 2))).toEqual(["t7", "t6"]);
});

test("what is only older than the batch isn't new", () => {
  const { show } = open();
  show(range(20, 1));
  // Somebody put it back on another device, so it was never in a batch here.
  expect(show([T(20), T(19.5), ...range(19, 1)]).batch).toMatchObject({ added: 0 });
});

test("new mail after the end begins at once, with no line about a batch", () => {
  const { show } = open();
  show(range(2, 1));
  const end = show([]);
  const now = show([T(5)]);
  expect(now).toMatchObject({ threads: [{ id: "t5" }], batch: { kind: "first", added: 0 } });
  expect(now.batch.nth).toBeGreaterThan(end.batch.nth);
});

test("a batch never gets more than core can move in one call", () => {
  const { show, showNew } = open();
  const threads = range(10, 1);
  show(threads);
  const more = [...range(130, 11), ...threads];
  show(more);
  showNew("home");
  const now = show(more);
  expect(now.threads).toHaveLength(100);
  expect(now.threads[0]?.id).toBe("t130");
  expect(now.batch.added).toBe(0);
});

test("those that were left come round after all the others, the longest left first", () => {
  const { show, ids, leave } = open();
  const threads = range(39, 1);
  show(threads);
  leave("home");
  expect(ids(threads)).toEqual(idsOf(threads.slice(13, 26)));
  leave("home");
  expect(show(threads).batch).toMatchObject({ kind: "next", next: 13 });
  leave("home");
  const again = show(threads);
  expect(again.threads).toEqual(threads.slice(0, 13));
  expect(again.batch).toMatchObject({ kind: "again", size: 13, next: 13 });
  // Mail that nobody has seen still goes first.
  const more = [T(50), ...threads];
  expect(show(more).batch).toMatchObject({ added: 1, next: 1 });
});

test("a thread that was left is new again once something comes in to it", () => {
  const { show, leave } = open();
  const threads = range(14, 1);
  show(threads);
  leave("home");
  show(threads);
  const now = [T(10, { arrived: 99, lastAt: at(99).toISOString() })];
  const all = [...now, ...threads.filter(({ id }) => id !== "t10")];
  expect(show(all).batch).toMatchObject({ added: 1, next: 1 });
  leave("home");
  expect(idsOf(show(all).threads)).toEqual(["t10"]);
});

test("what was there before can be put back, but not over the batch that it is still in", () => {
  const { show, ids, now, back, leave, showNew } = open();
  const threads = range(20, 1);
  show(threads);
  const before = now(["home"]);
  ids([T(21), ...threads]);
  showNew("home");
  back(before);
  expect(ids([T(21), ...threads])).toHaveLength(11);
  leave("home");
  show([T(21), ...threads]);
  back(before);
  expect(ids([T(21), ...threads])).toEqual(idsOf(threads.slice(0, 10)));
});

test("a batch that was put back doesn't turn before its threads are there", () => {
  const { show, ids, now, back } = open();
  const threads = range(20, 1);
  show(threads);
  const before = now(["home"]);
  const rest = threads.slice(10);
  show(rest);
  back(before);
  show(rest, rest.length, rest, false);
  expect(ids(threads)).toEqual(idsOf(threads.slice(0, 10)));
});

test("the next batch counts the threads on older pages, and asks for them in time", () => {
  const { show, ids } = open();
  const threads = range(50, 1);
  // 50 in all, and core has given 20 of them: batches of 13, 13, 12 and 12.
  const first = show(threads.slice(0, 20), 50);
  expect(first.threads).toHaveLength(13);
  expect(first.batch).toMatchObject({ isShort: true, waits: false, next: 13 });
  const given = threads.slice(0, 20);
  // They aren't all there yet, so it waits with an empty list.
  expect(show(threads.slice(13, 20), 37, given)).toMatchObject({
    threads: [],
    batch: { isShort: true, waits: true },
  });
  expect(ids(threads.slice(13, 40), 37, threads.slice(0, 40))).toEqual(
    idsOf(threads.slice(13, 26)),
  );
});

test("a thread that is only further down than what core gave is still in the batch", () => {
  const { show, ids } = open();
  const threads = range(5, 1);
  show(threads);
  const now = [...range(9, 6), T(5)];
  // Core gave only the newest.
  expect(show(now, 9).batch).toMatchObject({ isShort: true, waits: false });
  expect(ids([...now, ...range(4, 1)])).toEqual(idsOf(threads));
  // And if none of it is there, it waits for that.
  expect(show(range(9, 8), 9).batch).toMatchObject({ isShort: true, waits: true });
});

test("one that the user moved isn't further down, if core had given it", () => {
  const { show } = open();
  const threads = range(3, 1);
  show(threads, 3);
  expect(show(threads.slice(0, 2), 9, threads).batch.isShort).toBe(true);
  expect(show([], 6, threads).batch.waits).toBe(true);
  expect(idsOf(show(range(0, -5), 6, [...threads, ...range(0, -5)]).threads)).toHaveLength(6);
});

test("each account has its own", () => {
  const { show, settle, clear } = open();
  show(range(20, 1));
  const club = settle("club", {
    threads: [T(2)],
    given: { threads: [T(2)], more: false },
    total: 1,
  });
  expect(club).toMatchObject({ threads: [{ id: "t2" }], batch: { next: 0, kind: "first" } });
  show(range(10, 1));
  clear();
  expect(show(range(10, 1)).batch.kind).toBe("first");
});

/** The same from one shop, which folds. */
const shop = (minute: number, changes: Partial<Thread> = {}) =>
  T(minute, {
    senderKind: "bulk",
    people: [{ kind: "email", value: "orders@books.example" }],
    ...changes,
  });

test("a batch has up to 13 cards, and all the threads of a sender that folds are in one", () => {
  const { show } = open();
  // 20 from a shop among 12 others make 13 cards.
  const threads = range(32, 1).map((one, nth) => (nth < 12 ? one : shop(32 - nth)));
  expect(show(threads)).toMatchObject({ threads, batch: { size: 32, next: 0 } });
});

test("cards are evened out as threads are, and the numbers are of threads", () => {
  const { show, ids } = open();
  // The newest and the oldest are from the shop, so there are 14 cards.
  const threads = [shop(15), ...range(14, 2), shop(1)];
  const first = show(threads);
  expect(idsOf(first.threads)).toEqual(["t15", ...idsOf(range(14, 9)), "t1"]);
  expect(first.batch).toMatchObject({ size: 8, next: 7 });
  expect(ids(range(8, 2))).toEqual(idsOf(range(8, 2)));
});

test("a card that core can't move with the rest waits whole for the next batch", () => {
  const { show } = open();
  const many = Array.from({ length: 99 }, (_, nth) => shop(99 - nth));
  const threads = [T(101), T(100), ...many];
  const first = show(threads);
  expect(idsOf(first.threads)).toEqual(["t101", "t100"]);
  expect(first.batch).toMatchObject({ size: 2, next: 99, isShort: false });
  expect(show(many).threads).toHaveLength(99);
});

test("of a card that is too big by itself, as many come as core can move", () => {
  const { show } = open();
  const threads = Array.from({ length: 130 }, (_, nth) => shop(130 - nth));
  const first = show(threads, 400);
  expect(first.threads).toEqual(threads.slice(0, 100));
  // More of them can't make the next one bigger than it can be, but may bring other cards.
  expect(first.batch).toMatchObject({ size: 100, next: 30 + 12, isShort: true });
  expect(show(threads.slice(100)).threads).toHaveLength(30);
});

test("older threads are asked for until there are enough cards", () => {
  const { show } = open();
  const threads = [...Array.from({ length: 20 }, (_, nth) => shop(60 - nth)), ...range(40, 1)];
  // 20 are there, which are one card. The other 40 may be one each, so 11 cards are wanted.
  const early = show(threads.slice(0, 20), 60);
  expect(early).toMatchObject({ threads: [], batch: { isShort: true, waits: true, next: 30 } });
  const now = show(threads.slice(0, 50), 60);
  expect(now.threads).toEqual(threads.slice(0, 30));
  expect(now.batch).toMatchObject({ size: 30, next: 10, waits: false });
});

test("those that were left come back folded too, and count as cards", () => {
  const { show, leave } = open();
  const threads = [shop(20), ...range(19, 14), shop(13), shop(12)];
  show(threads);
  leave("home");
  const again = show(threads);
  expect(again.threads).toEqual(threads);
  expect(again.batch).toMatchObject({ kind: "again", size: 9 });
});
