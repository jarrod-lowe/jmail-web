import { expect, test } from "vitest";
import { copyOf, rule, startingRule } from "./fakes";
import { differing, missingFrom, newCopy, offerFor, spotFor } from "./starting";

const run = (...ids: string[]) => ids.map((id) => ({ run: id }));
const list = (...rules: ReturnType<typeof rule>[]) => [{ when: "message.arrives", rules }];
const join = startingRule("join");
const answers = startingRule("answers");
const back = startingRule("back");
const starting = {
  version: "1",
  lists: [{ when: "message.arrives", rules: [join, answers, back] }],
};
const withRev2 = {
  version: "2",
  lists: [{ when: "message.arrives", rules: [{ ...join, rev: 2, steps: run("b") }] }],
};

test("a starting rule is missing if no rule is a copy of it, whatever its ID", () => {
  const mine = copyOf(answers, { id: "mine" });
  expect(missingFrom(list(mine, rule("join")), starting)).toEqual([join, back]);
});

test("an offer is there only if the steps differ", () => {
  const now = withRev2.lists[0]?.rules[0];
  expect(offerFor(copyOf(join), withRev2)).toEqual({ now, isNew: true, isEdited: false });
  const edited = copyOf(join, { from: { id: "join", rev: 1, edited: true } });
  expect(offerFor(edited, withRev2)).toEqual({ now, isNew: true, isEdited: true });
  const kept = copyOf(join, { from: { id: "join", rev: 2, edited: true } });
  expect(offerFor(kept, withRev2)).toEqual({ now, isNew: false, isEdited: true });
  expect(offerFor(copyOf(join, { steps: run("b") }), withRev2)).toBeUndefined();
  expect(offerFor(copyOf(join), starting)).toBeUndefined();
  expect(offerFor(copyOf(startingRule("gone")), starting)).toBeUndefined();
  expect(offerFor(rule("join"), withRev2)).toBeUndefined();
});

test("the order of what is in a step makes no difference", () => {
  const one = [{ do: "a", args: { x: 1, y: [{ b: 2, c: 3 }] } }];
  const other = [{ args: { y: [{ c: 3, b: 2 }], x: 1 }, do: "a" }];
  expect(differing(one, other)).toEqual([new Set(), new Set()]);
});

test.each([
  ["abc", "abc", [], []],
  ["abc", "axc", [1], [1]],
  ["abc", "abxc", [], [2]],
  ["abc", "c", [0, 1], []],
  ["ab", "ba", [0], [1]],
  ["aab", "ab", [1], []],
  ["", "ab", [], [0, 1]],
])(
  "the steps %s and %s differ where one isn't in the other, in its order",
  (one, other, mine, now) => {
    const [first, second] = differing(run(...one.split("")), run(...other.split("")));
    expect([[...first], [...second]]).toEqual([mine, now]);
  },
);

test("a rule goes beside the copies of those that it is between", () => {
  const copies = list(copyOf(back), rule("own"), copyOf(join, { id: "mine" }));
  expect(spotFor(answers, copies, starting)).toEqual({ above: ["mine"], below: ["back"] });
  expect(spotFor(answers, list(rule("answers")), starting)).toEqual({ above: [], below: [] });
});

test("a new copy is on, and has another ID if a rule has that one", () => {
  const { rev: _rev, ...as } = join;
  const from = { id: "join", rev: 1, edited: false };
  expect(newCopy(join, [])).toEqual({ ...as, enabled: true, from });
  expect(newCopy(join, list(rule("join"), rule("join-2"))).id).toBe("join-3");
});
