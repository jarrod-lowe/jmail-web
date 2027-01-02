import { expect, test } from "vitest";
import type { Person } from "./core";
import { LONGEST_SEARCH } from "./core";
import {
  accountsFor,
  addressIn,
  countSet,
  datesProblem,
  type Filters,
  isSearchable,
  isSet,
  keyOf,
  NO_FILTERS,
  queryOf,
  readWanted,
  saysLabelled,
  saysPeople,
  saysPlaces,
  saysWhen,
  type Wanted,
  type When,
} from "./filters";

const hemi: Person = { kind: "email", value: "hemi@example.com", name: "Hemi Walker" };
const aroha: Person = { kind: "email", value: "aroha@example.com" };
const wanted = (filters: Partial<Filters> = {}, text = "roof"): Wanted => ({
  text,
  filters: { ...NO_FILTERS, ...filters },
});
const NOW = new Date("2027-03-31T01:02:03Z");
const sent = (one: Wanted, labels: string[] = []) => queryOf(one, new Set(labels), NOW);

test("only what is set is sent, and a sender without the name", () => {
  expect(sent(wanted())).toEqual({ text: "roof" });
  expect(sent(wanted({ from: [hemi] }, ""))).toEqual({
    filters: { from: [{ kind: "email", value: "hemi@example.com" }] },
  });
  expect(
    sent(wanted({ places: ["desk", "trash"], labels: ["lb_a"], unseen: true, flagged: true }), [
      "lb_a",
    ]),
  ).toEqual({
    text: "roof",
    filters: { places: ["desk", "trash"], labels: ["lb_a"], unseen: true, flagged: true },
  });
});

test("a label that isn't there any more isn't sent", () => {
  expect(sent(wanted({ labels: ["lb_a", "lb_b"] }), ["lb_b"]).filters).toEqual({
    labels: ["lb_b"],
  });
  expect(sent(wanted({ labels: ["lb_a"] }))).toEqual({ text: "roof" });
});

test.each<[When, string]>([
  [{ last: "7 days" }, "2027-03-24"],
  [{ last: "30 days" }, "2027-03-01"],
  [{ last: "12 months" }, "2026-03-31"],
])("%j is counted back from when it is sent", (when, day) => {
  const { since, before } = sent(wanted({ when })).filters ?? {};
  const at = new Date(since ?? "");
  const local = [at.getFullYear(), at.getMonth() + 1, at.getDate()];
  expect(local).toEqual(day.split("-").map(Number));
  expect([at.getMinutes(), at.getSeconds(), before]).toEqual([2, 3, undefined]);
});

test("the days that the user chose are whole ones, where the device is, and both count", () => {
  const filters = sent(wanted({ when: { from: "2026-09-27", to: "2026-12-31" } })).filters;
  expect(filters).toEqual({
    since: new Date(2026, 8, 27).toISOString(),
    before: new Date(2027, 0, 1).toISOString(),
  });
  expect(sent(wanted({ when: { to: "2026-12-31" } })).filters).toEqual({
    before: new Date(2027, 0, 1).toISOString(),
  });
});

test.each([
  ["", "", undefined],
  ["2026-12-31", "2026-12-31", undefined],
  ["2026-12-31", "", undefined],
  ["2026-12-31", "2026-12-30", "to"],
  ["0202-12-31", "", "from"],
  ["", "1970-01-01", "to"],
  ["", "9999-12-31", "to"],
  ["2026-02-30", "", "from"],
])("from %s to %s, what is wrong is: %s", (from, to, wrong) => {
  expect(datesProblem(from, to)?.which).toBe(wrong);
});

test("a search needs words or a sender, and not too many", () => {
  expect(isSearchable(wanted())).toBe(true);
  expect(isSearchable(wanted({ from: [hemi] }, " "))).toBe(true);
  expect(isSearchable(wanted({ unseen: true }, " "))).toBe(false);
  expect(isSearchable(wanted({ from: [hemi] }, "a".repeat(LONGEST_SEARCH + 1)))).toBe(false);
});

test("the order and the names make no other search, and anything else does", () => {
  const key = keyOf(wanted({ from: [hemi, aroha], places: ["desk", "now"] }));
  expect(keyOf(wanted({ from: [aroha, { ...hemi, name: "H" }], places: ["now", "desk"] }))).toBe(
    key,
  );
  const others: Partial<Filters>[] = [
    {},
    { from: [hemi] },
    { when: { last: "7 days" } },
    { when: { from: "2026-12-01" } },
    { when: { to: "2026-12-01" } },
    { places: ["desk"] },
    { labels: ["desk"] },
    { unseen: true },
    { flagged: true },
  ];
  expect(new Set(others.map((one) => keyOf(wanted(one)))).size).toBe(others.length);
  expect(others.map((one) => isSet(wanted(one).filters))).toEqual([
    false,
    ...others.slice(1).map(() => true),
  ]);
});

test("what the tab kept comes back, and so does a text from before there were filters", () => {
  const whole = wanted({
    from: [hemi, aroha],
    when: { from: "2026-12-01", to: "2026-12-02" },
    places: ["desk"],
    labels: ["lb_a"],
    unseen: true,
  });
  for (const one of [whole, wanted(), wanted({ from: [hemi], when: { last: "7 days" } }, "")]) {
    expect(readWanted(JSON.parse(JSON.stringify(one)))).toEqual(one);
  }
  expect(readWanted("roof")).toEqual(wanted());
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no text", { filters: NO_FILTERS }],
  ["no filters", { text: "roof" }],
  ["only spaces", "  "],
  ["neither words nor a sender", wanted({ unseen: true }, "")],
  [
    "a sender with no address",
    { text: "roof", filters: { ...NO_FILTERS, from: [{ kind: "email" }] } },
  ],
  ["an empty address", wanted({ from: [{ kind: "email", value: "" }] })],
  ["too many senders", wanted({ from: Array.from({ length: 11 }, () => hemi) })],
  ["a time that there isn't", { ...wanted(), filters: { ...NO_FILTERS, when: { last: "1 day" } } }],
  ["no time", { ...wanted(), filters: { ...NO_FILTERS, when: {} } }],
  ["days the wrong way round", wanted({ when: { from: "2026-12-02", to: "2026-12-01" } })],
  ["a place that is no word", wanted({ places: ["a b"] })],
  ["a label that is no own one", wanted({ labels: ["desk"] })],
  ["a mark that is no yes or no", { ...wanted(), filters: { ...NO_FILTERS, unseen: "yes" } }],
])("something kept with %s is no search", (_name, value) => {
  expect(readWanted(value)).toBeUndefined();
});

test.each([
  [" Hemi.Walker+roof@Example.COM ", "hemi.walker+roof@example.com"],
  ["hemi@bücher.example", "hemi@xn--bcher-kva.example"],
  ["hemi", undefined],
  ["@example.com", undefined],
  ["hemi@", undefined],
  ["hemi@example.com, aroha@example.com", undefined],
  ["Hemi <hemi@example.com>", undefined],
  ["hemi@example.com/x", undefined],
  ["hemi@example", undefined],
  [`${"a".repeat(1_000)}@example.com`, undefined],
])("the address in %s is %s", (typed, address) => {
  expect(addressIn(typed)).toBe(address);
});

const accounts = [
  {
    id: "home",
    labels: [
      { id: "lb_a", name: "A" },
      { id: "lb_b", name: "B" },
    ],
  },
  { id: "work", labels: [{ id: "lb_c", name: "C" }] },
];
test.each([
  [[], ["home", "work"]],
  [["lb_a", "lb_b"], ["home"]],
  [["lb_c"], ["work"]],
  // One that is gone doesn't count.
  [["lb_c", "lb_gone"], ["work"]],
  [["lb_gone"], ["home", "work"]],
])("with the labels %j the accounts %j are searched", (labels, those) => {
  expect(accountsFor({ ...NO_FILTERS, labels }, accounts).map(({ id }) => id)).toEqual(those);
});

const person = (nth: number): Person => ({ kind: "email", value: `p${nth}@example.com` });
test("each filter says what it is set to, and shortens what is long", () => {
  expect(saysPeople([])).toBeUndefined();
  expect(saysPeople([hemi])).toBe("Hemi Walker");
  expect(saysPeople([person(1)])).toBe("p1@example.com");
  expect(saysPeople([1, 2, 3].map(person))).toBe("3 people");
  expect(saysPlaces([])).toBeUndefined();
  expect(saysPlaces(["inbox"])).toBe("Sweep");
  expect(saysPlaces(["desk", "archive"])).toBe("Desk or Archive");
  expect(saysPlaces(["desk", "archive", "trash"])).toBe("3 places");
  expect(saysLabelled([])).toBeUndefined();
  expect(saysLabelled(["Bach"])).toBe("Bach");
  expect(saysLabelled(["Bach", "House"])).toBe("Bach and House");
  expect(saysLabelled(["Bach", "House", "Money"])).toBe("3 labels");
});

test.each<[When | undefined, string | undefined]>([
  [undefined, undefined],
  [{ last: "30 days" }, "Last 30 days"],
  [{ from: "2026-11-01" }, "Since 1 Nov 2026"],
  [{ to: "2026-12-24" }, "Until 24 Dec 2026"],
  [{ from: "2026-12-24", to: "2026-12-24" }, "24 Dec 2026"],
])("the time %j is said as %s", (when, says) => {
  expect(saysWhen(when, "en-NZ")).toBe(says);
});

test("two days are said as one stretch of time", () => {
  expect(saysWhen({ from: "2026-11-01", to: "2026-12-24" }, "en-NZ")).toMatch(
    /^1 Nov\s–\s24 Dec 2026$/,
  );
});

test("each kind of filter counts as one, however many it has", () => {
  expect(countSet(NO_FILTERS)).toBe(0);
  expect(countSet({ ...NO_FILTERS, places: ["desk", "now"] })).toBe(1);
  const four = wanted({
    from: [hemi, aroha],
    when: { last: "7 days" },
    places: ["desk"],
    labels: ["lb_a", "lb_b"],
  });
  expect(countSet(four.filters)).toBe(4);
  expect(countSet({ ...NO_FILTERS, unseen: true, flagged: true })).toBe(2);
});
