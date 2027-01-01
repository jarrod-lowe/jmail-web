import { expect, test } from "vitest";
import type { Thread } from "./core";
import { thread } from "./fakes";
import { foldTogether, foldsWith } from "./folds";

const from = (...values: string[]): Pick<Thread, "people"> => ({
  people: values.map((value) => ({ kind: "email", value, name: "Books" })),
});
const SHOP = from("orders@books.example");
const shop = (id: string) => thread({ id, senderKind: "organisation", ...SHOP });
const of = (changes: Partial<Thread>) => foldsWith(thread({ senderKind: "bulk", ...changes }));

test.each<[Thread["senderKind"], boolean]>([
  ["bulk", true],
  ["organisation", true],
  ["person", false],
  ["notification", false],
  ["unknown", false],
])("mail from a sender that is %s folds: %s", (senderKind, folds) => {
  expect(foldsWith(thread({ senderKind, ...SHOP })) !== undefined).toBe(folds);
});

test("the address counts and not the name, and capitals make no other address", () => {
  const own = of(SHOP);
  expect(of(from("Orders@Books.Example"))).toBe(own);
  expect(of({ people: [{ kind: "email", value: "orders@books.example", name: "Sale" }] })).toBe(
    own,
  );
  expect(of(from("news@books.example"))).not.toBe(own);
  expect(of({ people: [{ kind: "chat", value: "orders@books.example" }] })).not.toBe(own);
});

test("a thread that more than one wrote in stays on its own, and so does one from nobody", () => {
  expect(of(from("a@books.example", "b@books.example"))).toBeUndefined();
  expect(of(from())).toBeUndefined();
  // The same one, as two of its messages wrote it.
  expect(of(from("a@books.example", "A@books.example"))).toBe(of(from("a@books.example")));
});

test("the threads of one sender are where the first of them is, and the order stays", () => {
  const all = [shop("a"), thread({ id: "b" }), shop("c"), thread({ id: "d" }), shop("e")];
  const ids = foldTogether(all, (one) => one).map((card) => card.map(({ id }) => id));
  expect(ids).toEqual([["a", "c", "e"], ["b"], ["d"]]);
  expect(foldTogether(all, () => undefined)).toHaveLength(5);
});
