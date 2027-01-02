import { expect, test } from "vitest";
import { LONGEST_SEARCH } from "./core";
import { textsIn, threadEntry, threadFrom } from "./entry";
import { device } from "./fakes";
import { ALL, SEARCH } from "./lists";

const KEY = "jmail.searches";
const keep = (value?: string) => {
  const { sessionStorage } = device(fetch, WebSocket).openTab();
  if (value !== undefined) {
    sessionStorage.setItem(KEY, value);
  }
  return sessionStorage;
};

test("the history has only an ID of a search, and the tab has its text, also after a reload", () => {
  const tab = keep();
  const entry = textsIn(() => tab).entry("roof");
  expect(JSON.stringify(entry)).not.toContain("roof");
  expect(textsIn(() => tab).textOf(entry)).toBe("roof");
  expect(textsIn(() => keep()).textOf(entry)).toBeUndefined();
});

test("the same text again has the same ID, and another has its own", () => {
  const texts = textsIn(() => keep());
  const entry = texts.entry("roof");
  const other = texts.entry("leak");
  expect(texts.entry("roof")).toEqual(entry);
  expect([texts.textOf(entry), texts.textOf(other)]).toEqual(["roof", "leak"]);
});

test("nothing is left of the texts once they are forgotten", () => {
  const tab = keep();
  const texts = textsIn(() => tab);
  const entry = texts.entry("roof");
  texts.forget();
  expect([texts.textOf(entry), tab.getItem(KEY)]).toEqual([undefined, null]);
});

test.each<[string, string]>([
  ["no JSON", "{"],
  ["nothing", "null"],
  ["a text by itself", '"roof"'],
  ["only spaces", '{"a":"  "}'],
  ["a text that is no text", '{"a":{"b":1}}'],
  ["too long a text", JSON.stringify({ a: "a".repeat(LONGEST_SEARCH + 1) })],
])("with %s in the tab there is no text, and the next search works", (_name, value) => {
  const texts = textsIn(() => keep(value));
  expect(texts.textOf({ search: "a" })).toBeUndefined();
  expect(texts.textOf(texts.entry("roof"))).toBe("roof");
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["the path of a list", "/everything/search"],
  ["an ID that isn't there", { search: "b" }],
  ["the name of something that every object has", { search: "constructor" }],
  ["an ID that is no text", { search: { a: 1 } }],
])("an entry with %s is no search", (_name, state) => {
  expect(textsIn(() => keep('{"a":"roof"}')).textOf(state)).toBeUndefined();
});

test("a search works in a tab that can't keep its text", () => {
  const texts = textsIn(() => {
    throw new DOMException("No", "SecurityError");
  });
  const entry = texts.entry("roof");
  expect(texts.textOf(entry)).toBe("roof");
  texts.forget();
  expect(texts.textOf(entry)).toBeUndefined();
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
