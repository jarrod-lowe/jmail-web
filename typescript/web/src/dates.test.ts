import { expect, test } from "vitest";
import { fullTime, shortTime } from "./dates";

const show = (at: string, now: string, zone = "Pacific/Auckland") =>
  // Some versions of the browser put a narrow space before "am".
  shortTime(at, new Date(now), "en-NZ", zone).replaceAll(/\s/g, " ");

test.each([
  ["today", "2026-12-30T19:30:00Z", "2026-12-30T21:20:00Z", "8:30 am"],
  ["the first minute of today", "2026-12-30T11:00:00Z", "2026-12-30T21:20:00Z", "12:00 am"],
  ["the last minute of yesterday", "2026-12-30T10:59:59Z", "2026-12-30T21:20:00Z", "Yesterday"],
  [
    "just before midnight, just after it",
    "2026-12-30T10:59:59Z",
    "2026-12-30T11:00:01Z",
    "Yesterday",
  ],
  ["six days ago", "2026-12-24T21:00:00Z", "2026-12-30T21:20:00Z", "Fri"],
  ["seven days ago", "2026-12-23T21:00:00Z", "2026-12-30T21:20:00Z", "24 Dec"],
  ["yesterday, in another year", "2026-12-31T10:00:00Z", "2026-12-31T12:00:00Z", "Yesterday"],
  ["this week, in another year", "2026-12-29T21:00:00Z", "2027-01-01T21:00:00Z", "Wed"],
  ["longer ago, in another year", "2026-12-19T21:00:00Z", "2027-01-01T21:00:00Z", "20 Dec 2026"],
  ["a little ahead, as clocks differ", "2026-12-30T21:25:00Z", "2026-12-30T21:20:00Z", "10:25 am"],
  ["tomorrow", "2026-12-31T21:20:00Z", "2026-12-30T21:20:00Z", "1 Jan 2027"],
])("%s", (_name, at, now, shown) => {
  expect(show(at, now)).toBe(shown);
});

test("the day is that of the device's time zone", () => {
  const at = "2026-12-30T10:30:00Z";
  const now = "2026-12-30T12:00:00Z";
  expect(show(at, now)).toBe("Yesterday");
  expect(show(at, now, "Europe/London")).toBe("10:30 am");
});

test("the day after the clocks change is still one day later", () => {
  // Daylight saving began in New Zealand on 27 September 2026, a day of 23 hours.
  expect(show("2026-09-26T12:30:00Z", "2026-09-27T11:30:00Z")).toBe("Yesterday");
});

test.each([
  ["today", "2026-12-30T19:30:00Z", "8:30 am"],
  ["yesterday", "2026-12-29T18:00:00Z", "Yesterday 7:00 am"],
  ["longer ago", "2026-12-19T21:00:00Z", "20 Dec 10:00 am"],
])("the full time says when in the day: %s", (_name, at, shown) => {
  const now = new Date("2026-12-30T21:20:00Z");
  expect(fullTime(at, now, "en-NZ", "Pacific/Auckland").replaceAll(/\s/g, " ")).toBe(shown);
});
