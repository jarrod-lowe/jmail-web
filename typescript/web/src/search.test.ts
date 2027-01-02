import { expect, test } from "vitest";
import { result, thread } from "./fakes";
import { type Found, nearIn, saysFound, saysLimited, saysOnlyWords } from "./search";

const WORDS = { foundBy: ["words"] as const };
const NEAR = { foundBy: ["meaning"] as const };
const one = (id: string, { foundBy }: { foundBy: readonly ("words" | "meaning")[] }) =>
  result(thread({ id }), { foundBy: [...foundBy] });
const came = (...results: ReturnType<typeof one>[]): Found => ({
  given: { results, searchedByMeaning: true, asked: 1 },
});
const many = (number: number, by: typeof WORDS | typeof NEAR = WORDS) =>
  came(...Array.from({ length: number }, (_none, nth) => one(`t${nth}`, by)));

test.each<[string, Found, number, string]>([
  ["on its way", {}, 0, "Searching…"],
  ["that failed", { trouble: { why: "failed" } }, 0, ""],
  ["for nothing", came(), 0, "No email matches this."],
  ["for one", many(1), 1, "1 conversation"],
  ["for five", many(5), 5, "5 conversations, the best match first"],
  ["for five, of which one is gone", many(5), 4, "4 conversations, the best match first"],
  ["for two, which are both gone", many(2), 0, "There’s nothing here any more."],
  ["for as many as core gives", many(50), 50, "The best 50 matches"],
  [
    "that are only close",
    many(50, NEAR),
    50,
    "Nothing has these words. These are the closest in meaning.",
  ],
  [
    "that is only close",
    many(1, NEAR),
    1,
    "Nothing has these words. This is the closest in meaning.",
  ],
  [
    "of both kinds, of which the one with the words is gone",
    came(one("a", WORDS), one("b", NEAR), one("c", NEAR)),
    2,
    "2 conversations, the best match first",
  ],
])("a search %s says so", (_name, given, here, says) => {
  expect(saysFound(given, here)).toBe(says);
});

test("only what is close in meaning is marked, and not if all are", () => {
  expect([...nearIn(came(one("a", WORDS), one("b", NEAR)))]).toEqual(["b"]);
  expect([...nearIn(many(2, NEAR))]).toEqual([]);
  expect([...nearIn({})]).toEqual([]);
});

test("if only the words were searched, a line says so", () => {
  const given = { results: [], searchedByMeaning: false, asked: 1 };
  expect(saysOnlyWords({ given })).toContain("Only the words were searched just now.");
  expect(saysOnlyWords(many(1))).toBeUndefined();
  expect(saysOnlyWords({})).toBeUndefined();
});

test.each([
  ["2027-01-01T01:00:00Z", "2:00 pm"],
  // The answer took a moment, or core left off a part of a second.
  ["2027-01-01T01:00:00.900Z", "2:00 pm"],
  ["2027-01-01T00:59:59.200Z", "2:00 pm"],
  ["2027-01-01T11:00:00Z", "12:00 am"],
])("the user can search again at %s", (until, time) => {
  const says = saysLimited(new Date(until), "en-NZ", "Pacific/Auckland");
  expect(says).toBe(`You’ve searched a lot this hour. You can search again at ${time}.`);
});

test("if nobody knows when, it says so", () => {
  expect(saysLimited(undefined)).toBe("You’ve searched a lot this hour. Try again in a while.");
});
