import { expect, test } from "vitest";
import { contactOf, domainOf, toBlock } from "./contacts";
import { contact } from "./fakes";

/** Whose an address is, and which contacts get the label of whoever is blocked. */

const LABEL = "lb_blocked";
const ann = contact("Ann", ["ann@shop.example", "ann@home.example"]);
const shop = contact("Shop", ["@shop.example"]);
const nameOf = (address: string, ...all: (typeof ann)[]) => contactOf(address, all)?.name;
const sender = (value: string, name?: string) => ({
  kind: "email",
  value,
  ...(name !== undefined && { name }),
});

test.each([
  ["the whole address", "ann@shop.example", "Ann"],
  ["its domain", "bob@shop.example", "Shop"],
  ["a domain above", "bob@mail.eu.shop.example", "Shop"],
  ["no domain that only ends the same", "bob@evil-shop.example", undefined],
  ["no domain below", "bob@example", undefined],
  ["nobody", "bob@other.example", undefined],
])("a contact fits by %s", (_what, address, name) => {
  expect(nameOf(address, shop, ann)).toBe(name);
});

test("the closest match is the one, whatever their order", () => {
  const mail = contact("Mail", ["@mail.shop.example"]);
  for (const all of [
    [ann, shop, mail],
    [mail, shop, ann],
  ]) {
    expect(nameOf("bob@eu.mail.shop.example", ...all)).toBe("Mail");
    expect(nameOf("ann@shop.example", ...all)).toBe("Ann");
    expect(nameOf("ann@mail.shop.example", ...all)).toBe("Mail");
  }
});

test("an address with an @ in its first part is at the domain after the last one", () => {
  expect(nameOf('"x@other.example"@shop.example', shop)).toBe("Shop");
});

test("of very many domains above, only the shortest count, as in core", () => {
  const long = `${"a.".repeat(12)}shop.example`;
  const under = contact("Under", [`@${long.slice(2)}`]);
  expect(nameOf(`bob@${long}`, under)).toBeUndefined();
  expect(nameOf(`bob@${long}`, under, shop)).toBe("Shop");
  expect(nameOf(`bob@${long.slice(2)}`, under)).toBe("Under");
});

test("the address of a machine has no domain", () => {
  expect(domainOf("bob@[192.0.2.1]")).toBeUndefined();
  expect(domainOf("bob@192.0.2.1")).toBeUndefined();
  expect(domainOf("bob@shop.example")).toBe("@shop.example");
});

test("an address that nobody has gets a contact, with the name that the mail gives", () => {
  const long = "😀".repeat(101);
  expect(toBlock(sender("bob@shop.example", " Bob \u0007 B "), false, [shop], LABEL)).toEqual([
    { name: "Bob B", addresses: [{ kind: "email", value: "bob@shop.example" }], labels: [] },
  ]);
  expect(toBlock(sender("bob@shop.example", "\u200b"), false, [], LABEL)[0]).not.toHaveProperty(
    "name",
  );
  expect(toBlock(sender("bob@shop.example", long), false, [], LABEL)[0]?.name).toBe(
    "😀".repeat(100),
  );
});

test("a domain that nobody has gets a contact without a name", () => {
  expect(toBlock(sender("bob@shop.example", "Bob"), true, [], LABEL)).toEqual([
    { addresses: [{ kind: "email", value: "@shop.example" }], labels: [] },
  ]);
});

test("contacts that there are get the label, and the sender's own one first", () => {
  expect(toBlock(sender("ann@shop.example"), false, [shop, ann], LABEL)).toEqual([ann]);
  expect(toBlock(sender("ann@shop.example"), true, [shop, ann], LABEL)).toEqual([ann, shop]);
  const both = contact("Both", ["ann@shop.example", "@shop.example"]);
  expect(toBlock(sender("ann@shop.example"), true, [both], LABEL)).toEqual([both]);
});

test("one that has the label already is left alone", () => {
  const blocked = { ...shop, labels: [LABEL] };
  expect(toBlock(sender("ann@shop.example"), true, [blocked, ann], LABEL)).toEqual([ann]);
});

test("a contact for a domain above is another one", () => {
  expect(toBlock(sender("bob@mail.shop.example"), true, [shop], LABEL)).toEqual([
    { addresses: [{ kind: "email", value: "@mail.shop.example" }], labels: [] },
  ]);
});
