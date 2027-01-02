import { expect, test } from "vitest";
import { result, thread } from "./fakes";
import {
  backTo,
  type Found,
  type Given,
  nearIn,
  resultsIn,
  saysFound,
  saysLimited,
  saysMissing,
  saysOnlyWords,
} from "./search";

const WORDS = { foundBy: ["words"] as const };
const NEAR = { foundBy: ["meaning"] as const };
const one = (id: string, { foundBy }: { foundBy: readonly ("words" | "meaning")[] }) =>
  result(thread({ id }), { foundBy: [...foundBy] });
const answer = (results: ReturnType<typeof one>[], more: Partial<Given> = {}): Given => ({
  results,
  searchedByMeaning: true,
  sent: { text: "roof" },
  asked: 1,
  ...more,
});
const came = (...results: ReturnType<typeof one>[]): Found => ({ given: answer(results) });
/** What core answers without a text. */
const listed = (number: number, more: Partial<Given> = {}): Found => ({
  given: answer(
    Array.from({ length: number }, (_none, nth) => one(`t${nth}`, { foundBy: [] })),
    { sent: {}, searchedByMeaning: false, ...more },
  ),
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
  ["for a sender", listed(50), 50, "50 conversations, the newest first"],
  ["for a sender of one", listed(1), 1, "1 conversation"],
  ["for a sender of none", listed(0), 0, "No email matches this."],
  [
    "that went further back",
    { ...many(50), further: [answer([one("z", WORDS)])] },
    51,
    "51 conversations",
  ],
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
  const given = answer([], { searchedByMeaning: false });
  expect(saysOnlyWords({ given })).toContain("Only the words were searched just now.");
  expect(saysOnlyWords(many(1))).toBeUndefined();
  expect(saysOnlyWords({})).toBeUndefined();
  // There were no words, so that is no trouble.
  expect(saysOnlyWords(listed(1))).toBeUndefined();
});

test("what comes from further back is after the rest, with no thread twice", () => {
  const found: Found = {
    given: answer([one("a", WORDS), one("b", NEAR)], { completeBackTo: "2026-12-03T00:00:00Z" }),
    further: [
      answer([one("b", WORDS), one("c", WORDS)], {
        asked: 2,
        completeBackTo: "2026-11-03T00:00:00Z",
      }),
    ],
  };
  const those = resultsIn(found).map(({ thread: { id }, asked }) => [id, asked]);
  expect(those).toEqual([
    ["a", 1],
    ["b", 1],
    ["c", 2],
  ]);
  expect([...nearIn(found)]).toEqual(["b"]);
  expect(backTo(found)).toBe("2026-11-03T00:00:00Z");
  expect(backTo({ ...found, further: [answer([])] })).toBeUndefined();
  expect(backTo({})).toBeUndefined();
});

const missing = (found: Found) => saysMissing(found, "en-NZ", "Pacific/Auckland");
test("under the results it says what may be missing", () => {
  const completeBackTo = "2026-12-02T20:00:00Z";
  expect(missing({})).toEqual([]);
  expect(missing(many(2))).toEqual([]);
  expect(missing({ given: answer([], { completeBackTo }) })).toEqual([
    "Before 3 December 2026, only mail with your words was found.",
  ]);
  expect(missing(listed(2, { completeBackTo }))).toEqual([
    "Only mail since 3 December 2026 was looked at.",
  ]);
  expect(missing({ given: answer([], { incomplete: true }) })).toEqual([
    "Some email that matches may be missing. More filters or a shorter time may help.",
  ]);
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
