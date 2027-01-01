import { expect, test } from "vitest";
import { rulesAt, rulesPath, threadAt, threadPath } from "./address";

test("a thread's path has its IDs, and gives them back", () => {
  const address = { account: "madeup1", thread: "mfrggzdfmztwq2lknnwg23tpob" };
  expect(threadPath(address)).toBe("/threads/madeup1/mfrggzdfmztwq2lknnwg23tpob");
  expect(threadAt(threadPath(address))).toEqual(address);
});

test.each([
  "/",
  "/callback",
  "/threads",
  "/threads/a",
  "/threads/a/b/c",
  "/threads/a/",
  "/threads/../b",
  "/threads/a/%2e%2e",
  "/x/threads/a/b",
])("%s is no thread", (path) => {
  expect(threadAt(path)).toBeUndefined();
});

test("the rules have a path, and so has each of them", () => {
  const at = { account: "madeup1", rule: "replies-to-you_2" };
  expect(rulesPath()).toBe("/rules");
  expect(rulesPath({ at })).toBe("/rules/madeup1/replies-to-you_2");
  expect(rulesAt(rulesPath())).toEqual({});
  expect(rulesAt(rulesPath({ at }))).toEqual({ at });
});

test.each(["/", "/rules/", "/rules/a", "/rules/a/b/c", "/rules/a/9", "/rules/a/%2e", "/x/rules"])(
  "%s isn't the page of the rules",
  (path) => {
    expect(rulesAt(path)).toBeUndefined();
  },
);
