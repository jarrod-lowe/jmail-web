import { expect, test } from "vitest";
import { LONGEST_SEARCH } from "./core";
import { searchesIn, threadEntry, threadFrom } from "./entry";
import { device } from "./fakes";
import { NO_FILTERS, type Wanted } from "./filters";
import { ALL, SEARCH } from "./lists";

const words = (text: string): Wanted => ({ text, filters: NO_FILTERS });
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
  const entry = searchesIn(() => tab).entry(words("roof"));
  expect(JSON.stringify(entry)).not.toContain("roof");
  expect(searchesIn(() => tab).wantedOf(entry)).toEqual(words("roof"));
  expect(searchesIn(() => keep()).wantedOf(entry)).toBeUndefined();
});

test("the same text again has the same ID, and another has its own", () => {
  const texts = searchesIn(() => keep());
  const entry = texts.entry(words("roof"));
  const other = texts.entry(words("leak"));
  expect(texts.entry(words("roof"))).toEqual(entry);
  expect([texts.wantedOf(entry), texts.wantedOf(other)]).toEqual([words("roof"), words("leak")]);
});

test("the filters are kept with the text, and make a search of its own", () => {
  const tab = keep();
  const texts = searchesIn(() => tab);
  const plain = texts.entry(words("roof"));
  const unread = { text: "roof", filters: { ...NO_FILTERS, unread: true } };
  const entry = texts.entry(unread);
  expect(entry).not.toEqual(plain);
  expect(searchesIn(() => tab).wantedOf(entry)).toEqual(unread);
});

test("a text that the tab kept before there were filters is still a search", () => {
  const texts = searchesIn(() => keep('{"a":"roof"}'));
  expect(texts.wantedOf({ search: "a" })).toEqual(words("roof"));
  expect(texts.entry(words("roof"))).toEqual({ search: "a" });
});

test("nothing is left of the texts once they are forgotten", () => {
  const tab = keep();
  const texts = searchesIn(() => tab);
  const entry = texts.entry(words("roof"));
  texts.forget();
  expect([texts.wantedOf(entry), tab.getItem(KEY)]).toEqual([undefined, null]);
});

test.each<[string, string]>([
  ["no JSON", "{"],
  ["nothing", "null"],
  ["a text by itself", '"roof"'],
  ["only spaces", '{"a":"  "}'],
  ["a text that is no text", '{"a":{"b":1}}'],
  ["too long a text", JSON.stringify({ a: "a".repeat(LONGEST_SEARCH + 1) })],
])("with %s in the tab there is no text, and the next search works", (_name, value) => {
  const texts = searchesIn(() => keep(value));
  expect(texts.wantedOf({ search: "a" })).toBeUndefined();
  expect(texts.wantedOf(texts.entry(words("roof")))).toEqual(words("roof"));
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["the path of a list", "/everything/search"],
  ["an ID that isn't there", { search: "b" }],
  ["the name of something that every object has", { search: "constructor" }],
  ["an ID that is no text", { search: { a: 1 } }],
])("an entry with %s is no search", (_name, state) => {
  expect(searchesIn(() => keep('{"a":"roof"}')).wantedOf(state)).toBeUndefined();
});

test("a search works in a tab that can't keep its text", () => {
  const texts = searchesIn(() => {
    throw new DOMException("No", "SecurityError");
  });
  const entry = texts.entry(words("roof"));
  expect(texts.wantedOf(entry)).toEqual(words("roof"));
  texts.forget();
  expect(texts.wantedOf(entry)).toBeUndefined();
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
