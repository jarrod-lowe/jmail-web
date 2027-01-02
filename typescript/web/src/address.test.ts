import { expect, test } from "vitest";
import { isNewRule, newRulePath, rulesAt, rulesPath, threadAt, threadPath } from "./address";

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

test("the rule that the user is making has a path too", () => {
  expect(newRulePath("madeup1")).toBe("/rules/madeup1/+");
  const at = rulesAt("/rules/madeup1/+")?.at ?? { account: "", rule: "" };
  expect([at.account, isNewRule(at)]).toEqual(["madeup1", true]);
  expect(isNewRule({ account: "madeup1", rule: "school" })).toBe(false);
});

test.each(["/", "/rules/", "/rules/a", "/rules/a/b/c", "/rules/a/9", "/rules/a/%2e", "/x/rules"])(
  "%s isn't the page of the rules",
  (path) => {
    expect(rulesAt(path)).toBeUndefined();
  },
);
