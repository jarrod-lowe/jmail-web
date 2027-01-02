import { expect, test } from "vitest";
import type { Message, Rule } from "./core";
import { message, rule, ruleParts } from "./fakes";
import { beginFrom, factsOf } from "./facts";

/** What a rule can check of an email, and the rule that begins with that. */

type Person = Message["participants"][number];
const names = ruleParts();
const given = { names, labels: [] };
const from: Person = {
  role: "from",
  kind: "email",
  value: "enrol@westhill.example",
  name: "Westhill Pools",
};
const to = (value: string, role: Person["role"] = "to"): Person => ({ role, kind: "email", value });
const email = (changes: Partial<Message> = {}) =>
  message({
    title: "Term 1",
    participants: [from, to("sam@example.com")],
    senderKind: "organisation",
    ...changes,
  });
const facts = (changes: Partial<Message> = {}, parts = names) =>
  factsOf(email(changes), { ...given, names: parts });
const says = (...those: Parameters<typeof facts>) =>
  facts(...those).map(({ name, how, value }) => `${name} ${how} ${value}`);

test("an email from a proven sender has these", () => {
  expect(says()).toEqual([
    "from is enrol@westhill.example",
    "domains contains westhill.example",
    "to contains sam@example.com",
    "subject is Term 1",
    "sender kind is organisation",
  ]);
  expect(facts().map(({ step }) => step)).toEqual([
    { if: ["message.from", "is", ["enrol@westhill.example"]] },
    { if: ["message.domains", "contains", ["westhill.example"]] },
    { if: ["message.to", "contains", ["sam@example.com"]] },
    { if: ["message.subject", "is", ["Term 1"]] },
    { if: ["message.senderKind", "is", ["organisation"]] },
  ]);
});

test.each<[string, Partial<Message>]>([
  ["nobody knows who sent it", { senderVerified: "unknown" }],
  ["it isn't from who it says", { senderVerified: "no" }],
  [
    "it says that several sent it",
    { participants: [from, { ...from, value: "other@other.example" }, to("sam@example.com")] },
  ],
])("if %s, only what it claims is there", (_what, changes) => {
  expect(says(changes).slice(0, 3)).toEqual([
    "claimed from is enrol@westhill.example",
    "claimed domains contains westhill.example",
    "to contains sam@example.com",
  ]);
});

test("each address that it is to is there once, copies too", () => {
  const participants = [from, to("sam@example.com"), to("ana@example.com", "cc")];
  const all = says({ participants: [...participants, to("sam@example.com", "cc")] });
  expect(all.filter((one) => one.startsWith("to "))).toEqual([
    "to contains sam@example.com",
    "to contains ana@example.com",
  ]);
});

test("what the email doesn't have isn't there", () => {
  expect(says({ title: "", participants: [] })).toEqual(["sender kind is organisation"]);
  const other = { ...from, kind: "phone", value: "+64 0" };
  expect(says({ title: "x".repeat(names.limits.text + 1), participants: [other] })).toEqual([
    "from is +64 0",
    "sender kind is organisation",
  ]);
});

test("nor is what core doesn't say that a rule can check", () => {
  const without = ruleParts({
    modules: names.modules.map((one) => ({
      ...one,
      gives: one.gives
        .filter(({ key }) => key !== "domains")
        .map((sort) => (sort.values ? { ...sort, values: [] } : sort)),
    })),
  });
  expect(says({}, without)).not.toContain("domains contains westhill.example");
  expect(says({}, without)).not.toContain("sender kind is organisation");
  expect(says({}, without)).toHaveLength(3);
  expect(says({}, ruleParts({ modules: [] }))).toEqual([]);
});

const join = (id: string) => rule(id, { steps: [{ do: "joinThread", args: {} }] });
const begin = (rules: Rule[], changes: Partial<Message> = {}, ticked = [1, 3]) => {
  const all = facts(changes);
  const lists = [
    { when: "time.comes", rules: [join("other")] },
    { when: "message.arrives", rules },
  ];
  const chosen = ticked.flatMap((nth) => all[nth] ?? []);
  return beginFrom(email(changes), "swim", chosen, lists, given);
};

test("the rule looks at the message, checks what was ticked, and has an empty action", () => {
  const { when, has } = begin([]);
  expect(when).toBe("message.arrives");
  expect(has).toEqual({
    name: "Westhill Pools",
    thread: "swim",
    steps: [
      { run: "message", args: { message: { ref: "trigger.message" } } },
      { if: ["message.domains", "contains", ["westhill.example"]] },
      { if: ["message.subject", "is", ["Term 1"]] },
      { do: "", args: {} },
    ],
  });
  expect(begin([], {}, []).has.steps).toHaveLength(2);
});

test("it is called after the sender, or after their address", () => {
  const nameOf = (name?: string) => {
    const { name: _old, ...address } = from;
    const sender = name === undefined ? address : { ...address, name };
    return begin([], { participants: [sender] }).has.name;
  };
  expect(nameOf()).toBe("enrol@westhill.example");
  expect(nameOf(" ")).toBe("enrol@westhill.example");
  expect(nameOf(`${"x".repeat(79)}🏊`)).toBe("x".repeat(79));
  expect(begin([], { participants: [] }).has.name).toBe("");
});

test("it goes just below the last rule that joins a thread, or at the end", () => {
  const rules = [join("a"), rule("b"), join("c"), rule("d")];
  expect(begin(rules).place).toEqual({ above: ["c", "b", "a"], below: ["d"] });
  expect(begin([rule("b"), rule("d")]).place).toEqual({ above: ["d", "b"], below: [] });
});
