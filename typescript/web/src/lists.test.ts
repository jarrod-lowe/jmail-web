import { expect, test } from "vitest";
import { belongs, isLabelList, labelPath, listAt, placeName, ROW, tabOf, TABS } from "./lists";

test("the tabs, and what is in them", () => {
  expect(TABS.map(({ name, lists }) => [name, ...lists.map(({ id }) => id)])).toEqual([
    ["Sweep", "inbox"],
    ["Now", "now"],
    ["Waiting", "listen", "desk", "think", "day"],
    ["Everything", "all", "unseen", "flagged", "archive", "trash", "spam"],
  ]);
  expect(ROW.map(({ name }) => name)).toEqual([
    "Now",
    "Listen",
    "Desk",
    "Think",
    "A day",
    "Archive",
  ]);
});

test("each list has an address of its own", () => {
  const lists = TABS.flatMap((tab) => tab.lists);
  expect(new Set(lists.map(({ path }) => path)).size).toBe(lists.length);
  for (const list of lists) {
    expect(listAt(list.path)).toBe(list);
    expect(list.path).toMatch(/^\/[a-z/-]*$/);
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
  const ids = ["inbox", "desk", "trash", "day", "all", "unseen", "flagged", "constructor"];
  expect(ids.map(placeName)).toEqual([
    "Sweep",
    "Desk",
    "Trash",
    "Coming back",
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

test.each([
  ["inbox", true, ["inbox", "all", "unseen"]],
  ["desk", false, ["desk", "all"]],
  ["trash", true, ["trash"]],
  ["spam", true, ["spam"]],
  ["madeup", true, ["all", "unseen"]],
])("a thread in %s, unseen %s, is in %s", (place, unseen, lists) => {
  const all = TABS.flatMap((tab) => tab.lists).map(({ id }) => id);
  expect(all.filter((list) => belongs({ place, seen: !unseen, labels: [] }, list))).toEqual(lists);
});

test.each([
  ["inbox", ["inbox", "all", "flagged", "lb_a"]],
  ["archive", ["all", "flagged", "archive", "lb_a"]],
  ["trash", ["trash"]],
  ["spam", ["spam"]],
])("a thread in %s with a flag and a label is in %s", (place, lists) => {
  const one = { place, seen: true, labels: [{ id: place }, { id: "flagged" }, { id: "lb_a" }] };
  const all = [...TABS.flatMap((tab) => tab.lists).map(({ id }) => id), "lb_a", "lb_b"];
  expect(all.filter((list) => belongs(one, list))).toEqual(lists);
});

test("a label has an address of its own, with only its ID in it, under Everything", () => {
  const list = listAt(labelPath("lb_abc27"));
  expect(list).toEqual({ id: "lb_abc27", name: "Label", path: "/everything/label/lb_abc27" });
  expect(list && [isLabelList(list), tabOf(list)?.name]).toEqual([true, "Everything"]);
  for (const other of ["", "House", "archive", "lb_", "lb_a/b", "lb_A", "lb_a "]) {
    expect(listAt(`/everything/label/${other}`)).toBeUndefined();
  }
});
