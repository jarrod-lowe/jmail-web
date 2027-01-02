import { expect, test } from "vitest";
import { LONGEST_SEARCH } from "./core";
import { searchEntry, searchIn, threadEntry, threadFrom } from "./entry";
import { ALL, SEARCH } from "./lists";

test("the history keeps the text of a search for the login that made it, and no other", () => {
  const entry: unknown = JSON.parse(JSON.stringify(searchEntry("roof", "mine")));
  expect(searchIn(entry, "mine")).toBe("roof");
  expect(searchIn(entry, "other")).toBeUndefined();
  expect(searchIn(entry, null)).toBeUndefined();
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["the path of a list", "/everything/search"],
  ["no text", { mark: "mine" }],
  ["only spaces", { search: "  ", mark: "mine" }],
  ["a text that is no text", { search: { a: 1 }, mark: "mine" }],
  ["too long a text", { search: "a".repeat(LONGEST_SEARCH + 1), mark: "mine" }],
])("an entry with %s is no search", (_name, state) => {
  expect(searchIn(state, "mine")).toBeUndefined();
});

test("an entry with no mark isn't taken for that of a login with none", () => {
  expect(searchIn({ search: "roof", mark: null }, null)).toBeUndefined();
});

test("a thread's entry has its list, and the message that a search found", () => {
  expect(threadFrom(threadEntry(ALL))).toEqual({ list: ALL });
  expect(threadEntry(ALL)).toBe("/everything");
  expect(threadFrom(threadEntry(SEARCH, "abc234"))).toEqual({ list: SEARCH, message: "abc234" });
  expect(threadFrom(threadEntry(SEARCH))).toEqual({ list: SEARCH });
});

test.each<[string, unknown, object]>([
  ["nothing", null, {}],
  ["the path of a thread", "/threads/home/abc", {}],
  ["a list that isn't there", { list: "/nowhere", message: "abc" }, {}],
  ["a message that is no ID", { list: SEARCH.path, message: "a/../b" }, { list: SEARCH }],
  ["a message from another list", { list: ALL.path, message: "abc" }, { list: ALL }],
])("a thread's entry with %s is used only for what is right in it", (_name, state, from) => {
  expect(threadFrom(state)).toEqual(from);
});
