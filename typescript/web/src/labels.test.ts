import { expect, test } from "vitest";
import { thread } from "./fakes";
import { both, countOn, labelsOn, nameProblem, openLabels, sameName, tidy } from "./labels";

const label = (id: string, name: string) => ({ id: `lb_${id}`, name });
const HOUSE = label("a", "House");
const MONEY = label("b", "Money");
const on = (...ids: string[]) =>
  thread({
    place: "desk",
    labels: ids.map((id) => ({ id, by: "you", at: "2026-12-30T00:15:00Z" })),
  });

test("a name is tidied as core does it", () => {
  expect(tidy("  Big \t house\n")).toBe("Big house");
  expect(tidy("Cafe\u0301")).toBe("Caf\u00e9");
});

test.each([
  ["House", "hOUSE", true],
  ["Straße", "STRASSE", true],
  ["Café", "CAFE\u0301", true],
  ["House", "Houses", false],
])("%s and %s are the same name: %s", (one, other, same) => {
  expect(sameName(one, other)).toBe(same);
});

test.each<[string, string | undefined]>([
  ["Garden", undefined],
  ["x".repeat(60), undefined],
  ["🏡".repeat(60), undefined],
  ["", "A label needs a name."],
  ["\u200b", "A label needs a name."],
  ["x".repeat(61), "A label’s name can have up to 60 characters."],
  ["house", "You already have a label called “House”."],
  ["desk", "“Desk” is a place, so a label can’t have that name."],
  ["WAITING", "“Waiting” is a place, so a label can’t have that name."],
  ["Flagged", "jmail uses “Flagged” already, so a label can’t have that name."],
  ["all", "jmail uses “All” already, so a label can’t have that name."],
  ["labels", "jmail uses “Labels” already, so a label can’t have that name."],
])("the name %s has the problem %s", (name, problem) => {
  expect(nameProblem(name, [HOUSE, MONEY])).toBe(problem);
});

test("a label can keep its name, with other capital letters", () => {
  expect(nameProblem("HOUSE", [HOUSE, MONEY], HOUSE.id)).toBeUndefined();
  expect(nameProblem("money", [HOUSE, MONEY], HOUSE.id)).toMatch(/already/);
});

test("a thread shows the labels that there are, in the order of their names", () => {
  const all = [HOUSE, MONEY];
  expect(labelsOn(on("desk", "flagged", "lb_b", "lb_a", "lb_gone"), all)).toEqual(all);
});

test("what counts towards the most on a thread is every label of the user's, also a deleted one", () => {
  expect(countOn(on("desk", "flagged", "lb_b", "lb_gone"))).toBe(2);
});

test("several names are put together", () => {
  expect([["A"], ["A", "B"], ["A", "B", "C"]].map(both)).toEqual(["A", "A and B", "A, B and C"]);
});

function open() {
  let now = 0;
  const tick = () => {
    now += 1;
    return now;
  };
  const labels = openLabels(tick);
  const names = (asked: number, given = [HOUSE, MONEY], account = "home") =>
    labels.of(account, given, asked).map(({ name }) => name);
  return { ...labels, tick, names };
}

test("a new, a renamed and a deleted label show at once, in the order of their names", () => {
  const { begin, names } = open();
  begin({ account: "home", id: "lb_new1", name: "garden", isNew: true });
  begin({ account: "home", id: HOUSE.id, name: "Zoo" });
  expect(names(0)).toEqual(["garden", "Money", "Zoo"]);
  begin({ account: "home", id: MONEY.id, name: undefined });
  expect(names(0)).toEqual(["garden", "Zoo"]);
  expect(names(0, [HOUSE], "club")).toEqual(["House"]);
});

test("a change that core refused leaves the labels as they were", () => {
  const { begin, end, names } = open();
  const change = { account: "home", id: HOUSE.id, name: undefined };
  begin(change);
  end(change);
  expect(names(0)).toEqual(["House", "Money"]);
});

test("core's answer counts until what core gave is newer", () => {
  const { begin, end, names, tick } = open();
  const early = tick();
  const change = { account: "home", id: "lb_new1", name: "Garden", isNew: true };
  begin(change);
  end(change, { id: "lb_c", name: "Garden 2" });
  expect(names(early)).toEqual(["Garden 2", "House", "Money"]);
  expect(names(tick())).toEqual(["House", "Money"]);
});

test("a label that core says isn't there goes, until a newer answer has it", () => {
  const { gone, names, tick } = open();
  const early = tick();
  gone("home", HOUSE.id);
  expect(names(early)).toEqual(["Money"]);
  expect(names(tick())).toEqual(["House", "Money"]);
});
