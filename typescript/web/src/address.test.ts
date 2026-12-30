import { expect, test } from "vitest";
import { threadAt, threadPath } from "./address";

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
