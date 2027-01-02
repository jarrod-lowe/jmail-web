import { expect, test } from "vitest";
import {
  dayOf,
  dayProblem,
  inDays,
  lastDay,
  longDay,
  momentOf,
  nextDays,
  sayHour,
  shortDay,
  soonest,
} from "./days";

const HOME = { timeZone: "Pacific/Auckland", dayStartsAt: 7 };
const NOW = new Date("2027-01-02T02:00:00Z");

test.each([
  ["summer", "2027-01-08", "2027-01-07T18:00:00.000Z"],
  ["the day before the clocks go back", "2027-04-03", "2027-04-02T18:00:00.000Z"],
  ["the day that they go back", "2027-04-04", "2027-04-03T19:00:00.000Z"],
  ["winter", "2027-07-01", "2027-06-30T19:00:00.000Z"],
  ["the day before they go forward", "2027-09-25", "2027-09-24T19:00:00.000Z"],
  ["the day that they go forward", "2027-09-26", "2027-09-25T18:00:00.000Z"],
])("a day starts at 7 am there, in %s", (_, day, moment) => {
  expect(momentOf(day, HOME)).toBe(moment);
  expect(dayOf(moment, HOME)).toBe(day);
});

test("an hour that the clocks skip is the one after it", () => {
  expect(momentOf("2027-09-26", { ...HOME, dayStartsAt: 2 })).toBe("2027-09-25T14:00:00.000Z");
});

test("the time zone of the account counts, and not that of the device", () => {
  expect(momentOf("2027-01-08", { timeZone: "Europe/London", dayStartsAt: 0 })).toBe(
    "2027-01-08T00:00:00.000Z",
  );
  expect(dayOf("2027-01-08T11:30:00Z", HOME)).toBe("2027-01-09");
});

test("the days on offer are the 13 from tomorrow, also over the end of a year", () => {
  const days = nextDays(new Date("2026-12-30T12:00:00Z"), HOME);
  expect([days.length, days[0], days.at(-1)]).toEqual([13, "2027-01-01", "2027-01-13"]);
});

test("core takes 400 days, and no more", () => {
  // It is 3 pm there, so 7 am of the 400th day from today is less than 400 days ahead.
  expect(lastDay(NOW, HOME)).toBe("2028-02-06");
  // At 6 am it is more.
  expect(lastDay(new Date("2027-01-01T17:00:00Z"), HOME)).toBe("2028-02-05");
  for (const now of [NOW, new Date("2027-01-01T17:00:00Z"), new Date("2027-08-20T18:30:00Z")]) {
    const ahead = Date.parse(momentOf(lastDay(now, HOME), HOME)) - now.getTime();
    expect(ahead).toBeLessThanOrEqual(400 * 86_400_000);
    expect(ahead).toBeGreaterThan(399 * 86_400_000 - 3_600_000);
  }
});

test.each([
  ["", "Choose a day first."],
  ["2026-12-25", "Choose tomorrow or a later day."],
  ["2027-01-02", "Choose tomorrow or a later day."],
  ["2027-01-03", undefined],
  ["2028-02-06", undefined],
  ["2028-02-07", "Choose a day up to Sunday 6 February 2028."],
  ["12027-01-08", "Choose a day up to Sunday 6 February 2028."],
])("of the day %j it says %j", (day, says) => {
  expect(dayProblem(day, NOW, HOME, "en-GB")?.replaceAll(",", "")).toBe(says);
});

const of = (id: string, at?: string) => ({ id, ...(at !== undefined && { timer: { at } }) });

test("threads are in groups by day, those that are late are today's, and those with no time last", () => {
  const threads = soonest([
    of("none"),
    of("later", "2027-01-10T18:00:00Z"),
    of("monday", "2027-01-03T18:00:00Z"),
    of("late", "2026-12-30T18:00:00Z"),
    of("other"),
    of("monday too", "2027-01-04T02:00:00Z"),
    of("today", "2027-01-02T03:00:00Z"),
  ]);
  expect(
    inDays(threads, NOW, HOME).map(({ day, threads: those }) => [
      day,
      ...those.map(({ id }) => id),
    ]),
  ).toEqual([
    ["2027-01-02", "late", "today"],
    ["2027-01-04", "monday", "monday too"],
    ["2027-01-11", "later"],
    [undefined, "none", "other"],
  ]);
});

const plain = (text: string) => text.replaceAll(",", "").replaceAll(/\s/g, " ");

test("days and hours in words, with the year only if it is another", () => {
  expect(plain(longDay("2027-01-08", NOW, HOME, "en-GB"))).toBe("Friday 8 January");
  expect(plain(longDay("2028-01-07", NOW, HOME, "en-GB"))).toBe("Friday 7 January 2028");
  expect(shortDay("2027-01-08", NOW, HOME, "en-GB")).toBe("8 Jan");
  expect(shortDay("2028-01-07", NOW, HOME, "en-GB")).toBe("7 Jan 2028");
  expect(plain(sayHour(7, "en-NZ"))).toBe("7 am");
});
