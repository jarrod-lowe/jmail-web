import { expect, test } from "vitest";
import type { Thread } from "./core";
import { thread } from "./fakes";
import { orderOf } from "./groups";
import { ALL, ARCHIVE, DAY, type List, NOW, SWEEP } from "./lists";

const HOME = { timeZone: "Pacific/Auckland", dayStartsAt: 7 };
/** It is 2 January at 4 pm there. */
const now = new Date("2027-01-02T03:00:00Z");

const groups = (list: List, threads: Thread[]) => {
  const order = orderOf(list);
  return order
    ?.group(order.arrange(threads), now, HOME, "en-GB")
    .map((one) => [one.heading?.replace(",", ""), ...one.threads.map(({ id }) => id)]);
};

const due = (id: string, at?: string) =>
  thread({ id, place: "day", ...(at !== undefined && { timer: { at, by: "you", values: {} } }) });

test("what is coming back is by day, what is late is today's, and what has no time last", () => {
  expect(
    groups(DAY, [
      due("none"),
      due("later", "2027-01-10T18:00:00Z"),
      due("monday", "2027-01-03T18:00:00Z"),
      due("late", "2026-12-30T18:00:00Z"),
      due("other"),
      due("monday too", "2027-01-04T02:00:00Z"),
      due("today", "2027-01-02T03:00:00Z"),
    ]),
  ).toEqual([
    ["Today", "late", "today"],
    ["Monday 4 January", "monday", "monday too"],
    ["Monday 11 January", "later"],
    ["No day", "none", "other"],
  ]);
});

const came = (id: string, at: string, more: { by?: string; from?: string } = {}) =>
  thread({ id, place: "now", labels: [{ id: "now", by: "its-time", from: "day", at, ...more }] });

test("what a rule brought back is on top of Now, the last first, and today is the account's", () => {
  expect(
    groups(NOW, [
      came("by hand", "2027-01-02T02:00:00Z", { by: "you" }),
      came("from Desk", "2027-01-02T02:00:00Z", { from: "desk" }),
      // That is 11:59 pm on 1 January there, and midnight.
      came("yesterday", "2027-01-01T10:59:00Z"),
      came("first", "2027-01-01T11:00:00Z"),
      came("week", "2026-12-26T18:00:00Z"),
      came("answered", "2027-01-02T01:00:00Z", { by: "answers" }),
      // Core's clock can be ahead.
      came("ahead", "2027-01-02T12:00:00Z"),
      thread({ id: "plain", place: "now" }),
    ]),
  ).toEqual([
    ["Back today", "ahead", "answered", "first"],
    ["Came back earlier", "yesterday", "week"],
    ["The rest", "by hand", "from Desk", "plain"],
  ]);
});

test("a label that doesn't say who put it on, or when, isn't of a thread that is back", () => {
  const threads = [
    came("no who", "2027-01-02T01:00:00Z", { by: "" }),
    came("no time", ""),
    came("odd time", "odd"),
  ];
  expect(groups(NOW, threads)).toEqual([[undefined, "no who", "no time", "odd time"]]);
});

test("with nothing back, Now has no headings", () => {
  expect(groups(NOW, [thread({ id: "a" }), thread({ id: "b" })])).toEqual([[undefined, "a", "b"]]);
  expect(groups(NOW, [])).toEqual([]);
  expect(groups(NOW, [came("only", "2027-01-02T01:00:00Z")])).toEqual([["Back today", "only"]]);
});

test.each([SWEEP, ALL, ARCHIVE])("$name is in core's order", (list) => {
  expect(orderOf(list)).toBeUndefined();
});
