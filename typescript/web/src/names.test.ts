import { expect, test } from "vitest";
import { hue, initial, shownName } from "./names";

const person = (name?: string) => ({
  kind: "email",
  value: "moana@example.com",
  ...(name === undefined ? {} : { name }),
});

test.each([
  ["a name", "Moana", "Moana"],
  ["no name", undefined, "moana@example.com"],
  ["an empty name", "  ", "moana@example.com"],
  ["a name that nobody can see", "\u200B\u202E\u2060", "moana@example.com"],
])("%s", (_name, given, shown) => {
  expect(shownName(person(given))).toBe(shown);
});

test.each([
  ["moana", "M"],
  ['"Moana"', "M"],
  ["  (Tama)", "T"],
  ["ängel", "Ä"],
  ["a\u0308ngel", "A\u0308"],
  ["渡辺", "渡"],
  ["2degrees", "2"],
  ["👩‍👧 Family", "👩‍👧"],
  ["𝒥arrah", "𝒥"],
  ["...", "?"],
  ["", "?"],
])("the initial of %s is %s", (name, shown) => {
  expect(initial(name)).toBe(shown);
});

test("a name always has the same colour, and names have different ones", () => {
  const names = ["Moana", "Tama", "ParcelPath", "The Morning Tide", "bookings@example.com", "渡辺"];
  const hues = names.map(hue);
  expect(names.map(hue)).toEqual(hues);
  expect(new Set(hues).size).toBeGreaterThan(2);
  expect(hues.every((one) => Number.isInteger(one) && one >= 0 && one < 8)).toBe(true);
});
