import { expect, test } from "vitest";
import { belongs, listAt, placeName, ROW, TABS } from "./lists";

test("the tabs, and what is in them", () => {
  expect(TABS.map(({ name, lists }) => [name, ...lists.map(({ id }) => id)])).toEqual([
    ["Sweep", "inbox"],
    ["Now", "now"],
    ["Waiting", "listen", "desk", "think"],
    ["Everything", "all", "unread", "archive", "trash", "spam"],
  ]);
  expect(ROW.map(({ name }) => name)).toEqual(["Now", "Listen", "Desk", "Think", "Archive"]);
});

test("each list has an address of its own", () => {
  const lists = TABS.flatMap((tab) => tab.lists);
  expect(new Set(lists.map(({ path }) => path)).size).toBe(lists.length);
  for (const list of lists) {
    expect(listAt(list.path)).toBe(list);
    expect(list.path).toMatch(/^\/[a-z/]*$/);
  }
  for (const other of [
    "/now/",
    "/waiting",
    "/threads/a/b",
    "",
    null,
    undefined,
    "from the inbox",
  ]) {
    expect(listAt(other)).toBeUndefined();
  }
});

test("a place has the app's name for it, or none", () => {
  expect(["inbox", "desk", "trash", "day", "all", "unread", "constructor"].map(placeName)).toEqual([
    "Sweep",
    "Desk",
    "Trash",
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

test.each([
  ["inbox", true, ["inbox", "all", "unread"]],
  ["desk", false, ["desk", "all"]],
  ["trash", true, ["trash"]],
  ["spam", true, ["spam"]],
  ["madeup", true, ["all", "unread"]],
])("a thread in %s, unread %s, is in %s", (place, unread, lists) => {
  const all = TABS.flatMap((tab) => tab.lists).map(({ id }) => id);
  expect(all.filter((list) => belongs({ place, unread }, list))).toEqual(lists);
});
