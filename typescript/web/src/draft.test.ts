import { expect, test } from "vitest";
import type { Rule } from "./core";
import {
  addStep,
  changeStep,
  changesOf,
  contentOf,
  choicesFor,
  comparisonsFor,
  type Draft,
  dropStep,
  isChanged,
  moveStep,
  mistakesIn,
  newDraft,
  openDraft,
  partsFor,
  refused,
  type Step,
  toCheck,
  valuesOver,
  withArg,
  withHow,
  withoutArg,
  withPart,
  withRef,
  withValues,
} from "./draft";
import { rule, ruleParts } from "./fakes";

/** What a rule becomes while the user changes it. */

const names = ruleParts();
const labels = [{ id: "lb_school", name: "School" }];
const given = { names, labels, when: "message.arrives" };
const look: Step = { run: "message", args: { message: { ref: "trigger.message" } } };
const find: Step = { run: "findThread", args: { message: { ref: "trigger.message" } } };
const domains: Step = { if: ["message.domains", "contains", ["a.example"]] };
const toNow: Step = {
  do: "moveThread",
  args: { thread: { ref: "message.thread" }, place: { id: "now" } },
};
const draftOf = (steps: Step[], changes: Partial<Rule> = {}): Draft =>
  openDraft("home", rule("school", { description: "Why.", steps, ...changes }));
const stepsOf = (draft: Draft) => draft.steps.map(({ step }) => step);
const keyOf = (draft: Draft, nth: number) => draft.steps[nth]?.key ?? -1;
const over = (...steps: Step[]) => valuesOver(steps, steps.length, given);
const refs = (...steps: Step[]) => over(...steps).map(({ ref }) => ref);
const ids = (form: "run" | "do", when: string) =>
  partsFor(form, { ...given, when }).map(({ id }) => id);
const says = (draft: Draft, tried = true) =>
  mistakesIn({ ...draft, isTried: tried }, given).map(({ says: text }) => text);
const sortOf = (ref: string, ...steps: Step[]) => {
  const sort = over(...steps).find((one) => one.ref === ref)?.sort;
  if (!sort) {
    throw new Error(`nothing gives ${ref}`);
  }
  return sort;
};

test("a draft starts as the rule, and then only what changed is sent", () => {
  const draft = draftOf([look, toNow]);
  expect(isChanged(draft)).toBe(false);
  expect(changesOf(draft)).toEqual({});
  expect(changesOf({ ...draft, name: " Kura " })).toEqual({ name: "Kura" });
  expect(changesOf({ ...draft, description: "" })).toEqual({ description: "" });
  expect(changesOf(dropStep(draft, keyOf(draft, 1)))).toEqual({ steps: [look] });
  expect(isChanged({ ...draft, name: "School  " })).toBe(false);
});

test("steps are added at the end and opened, moved and deleted", () => {
  let draft = addStep(draftOf([look]), "if");
  expect(stepsOf(draft)).toEqual([look, { if: ["", ""] }]);
  expect(draft.open).toBe(keyOf(draft, 1));
  draft = addStep(draft, "stop");
  expect(stepsOf(draft)[2]).toEqual({ stop: true });
  draft = moveStep(draft, keyOf(draft, 2), "up");
  expect(stepsOf(draft)).toEqual([look, { stop: true }, { if: ["", ""] }]);
  expect(stepsOf(moveStep(draft, keyOf(draft, 0), "up"))).toEqual(stepsOf(draft));
  draft = dropStep(draft, keyOf(draft, 1));
  expect(stepsOf(draft)).toEqual([look, { if: ["", ""] }]);
  expect(new Set(draft.steps.map(({ key }) => key)).size).toBe(2);
});

test("a form of step that the app doesn't know isn't added", () => {
  const draft = draftOf([look]);
  expect(addStep(draft, "dance")).toBe(draft);
});

test("only what the steps above give can be used", () => {
  expect(refs()).toEqual(["trigger.message", "trigger.now"]);
  expect(refs(look)).toContain("message.domains");
  expect(refs(find)).not.toContain("message.domains");
  // An action gives something too, and a module that runs twice gives it once.
  expect(refs({ do: "joinThread" })).toContain("joinThread.thread");
  expect(refs(look, look).filter((ref) => ref === "message.from")).toHaveLength(1);
});

test("only what an if can compare is offered to check", () => {
  const all = toCheck(over(look), given).map(({ ref }) => ref);
  expect(all).toEqual(expect.arrayContaining(["message.domains", "trigger.now"]));
  const noNow = {
    ...given,
    names: { ...names, kinds: names.kinds.filter(({ kind }) => kind !== "moment") },
  };
  expect(toCheck(over(look), noNow).map(({ ref }) => ref)).not.toContain("trigger.now");
});

test("modules and actions are those for the event", () => {
  expect(ids("run", "message.arrives")).toContain("github");
  expect(ids("run", "time.comes")).not.toContain("github");
  expect(ids("do", "time.comes")).toContain("setThread");
  expect(ids("do", "message.arrives")).not.toContain("setThread");
  expect(ids("do", "moon.rises")).toEqual([]);
});

test("a module or an action gets what only one value above can be", () => {
  expect(withPart({ run: "", args: {} }, "message", over(), given)).toEqual(look);
  expect(withPart({ do: "", args: {} }, "moveThread", over(look), given)).toEqual({
    do: "moveThread",
    args: { thread: { ref: "message.thread" }, place: undefined },
  });
  // Two could be meant here, and the user has to say which.
  expect(withPart({ do: "", args: {} }, "moveThread", over(look, find), given).args).toEqual({
    thread: undefined,
    place: undefined,
  });
});

test("another action keeps what it takes too, and nothing else", () => {
  const label: Step = {
    do: "labelThread",
    args: { thread: { ref: "findThread.thread" }, label: { id: "lb_school" } },
  };
  const values = over(look, find);
  expect(withPart(label, "unlabelThread", values, given)).toEqual({
    ...label,
    do: "unlabelThread",
  });
  expect(withPart(label, "moveThread", values, given).args).toEqual({
    thread: { ref: "findThread.thread" },
    place: undefined,
  });
});

test("an argument that isn't always needed is there only once the user sets it", () => {
  const times = withPart({ run: "", args: {} }, "times", over(), given);
  expect(times.args).toEqual({ from: { ref: "trigger.now" }, timeZone: undefined });
  const later = withArg(times, "plusDays", 7);
  expect(later.args).toMatchObject({ plusDays: 7 });
  expect(withoutArg(later, "plusDays")).toEqual(times);
});

test("what can be chosen comes from the kind, with the account's labels and the values above", () => {
  const values = over(look, { run: "thread", args: {} });
  const action = names.actions.find(({ id }) => id === "labelThread");
  const label = action?.takes.find(({ key }) => key === "label");
  const choices = (sort: Parameters<typeof choicesFor>[0]) => choicesFor(sort, values, given);
  expect(label && choices(label).fixed).toEqual([{ id: "flagged" }, { id: "lb_school" }]);
  const place = choices(sortOf("thread.place", { run: "thread", args: {} }));
  expect(place.fixed).toContainEqual({ id: "archive" });
  expect(place.refs).toEqual(["thread.place"]);
  expect(choices(sortOf("message.incoming", look)).fixed).toEqual([true, false]);
  expect(choices(sortOf("message.senderKind", look)).fixed).toContain("bulk");
  const text = choices(sortOf("message.subject", look));
  expect(text.typed).toBe("text");
  expect(text.refs).toEqual(expect.arrayContaining(["message.from", "thread.onlyFrom"]));
  expect(choices(sortOf("message.toCount", look)).typed).toBe("number");
});

test("a choice fits another only if that has all that it can be", () => {
  const kind = sortOf("message.senderKind", look);
  const values = over(look, { run: "github", args: {} });
  expect(choicesFor(kind, values, given).refs).toEqual(["message.senderKind"]);
});

test("another value to check keeps the rest only if it is of the same sort", () => {
  const values = over(look);
  const step = withRef(domains, "message.claimedDomains", values, given);
  expect(step).toEqual({ if: ["message.claimedDomains", "contains", ["a.example"]] });
  expect(withRef(domains, "message.incoming", values, given)).toEqual({
    if: ["message.incoming", "is", []],
  });
  expect(withRef({ if: ["", ""] }, "trigger.now", values, given)).toEqual({
    if: ["trigger.now", "exists"],
  });
});

test("a comparison has values only if it takes them", () => {
  expect(comparisonsFor(sortOf("message.toCount", look), given).map(({ id }) => id)).toEqual([
    "is",
    "isNot",
    "atLeast",
    "exists",
    "missing",
  ]);
  const exists = withHow(domains, "exists", given);
  expect(exists).toEqual({ if: ["message.domains", "exists"] });
  expect(withHow(exists, "containsNot", given)).toEqual({
    if: ["message.domains", "containsNot", []],
  });
  expect(withHow(domains, "endsWith", given)).toEqual({
    if: ["message.domains", "endsWith", ["a.example"]],
  });
  expect(withValues(domains, ["b.example"])).toEqual({
    if: ["message.domains", "contains", ["b.example"]],
  });
});

test("what is empty is a mistake only once the user has tried to save", () => {
  let draft = addStep(addStep(addStep(draftOf([look]), "if"), "do"), "run");
  expect(says(draft, false)).toEqual([]);
  expect(says(draft)).toEqual([
    "Choose a value to check.",
    "Choose an action.",
    "Choose what to run.",
  ]);
  draft = draftOf([
    look,
    { if: ["message.domains", "contains", []] },
    { do: "labelThread", args: { thread: { ref: "message.thread" }, label: undefined } },
    { run: "times", args: { from: { ref: "trigger.now" }, timeZone: "" } },
    { do: "setMessage", args: { message: { ref: "trigger.message" } } },
  ]);
  expect(says({ ...draft, name: "  " })).toEqual([
    "Give it a name.",
    "Add something to compare it with.",
    "Choose the label.",
    "Fill in the time zone.",
    "Set at least one thing.",
  ]);
  expect(says(draftOf([]))).toEqual(["Add at least one step."]);
});

test("a value that no step above gives is a mistake at once", () => {
  const draft = draftOf([domains, look, toNow]);
  expect(says(draft, false)).toEqual(["No step above it gives “Message › domains”."]);
  const moved = moveStep(draft, keyOf(draft, 1), "up");
  expect(says(moved)).toEqual([]);
  const values = draftOf([look, { if: ["message.from", "is", [{ ref: "thread.onlyFrom" }]] }]);
  expect(says(values)).toEqual(["No step above it gives “Thread › only from”."]);
  const args = draftOf([toNow]);
  expect(mistakesIn(args, given)).toMatchObject([
    { step: keyOf(args, 0), says: "No step above it gives “Message › thread”." },
  ]);
});

test("what the app doesn't know is no mistake of its own", () => {
  const odd = [
    { run: "moon", args: { phase: 3 } },
    { if: ["moon.phase", "is", [3]] },
    { run: "timer", args: { thread: { ref: "moon.thread" } } },
    { if: ["timer.what", "is", ["Renew"]] },
    {},
  ];
  expect(says(draftOf(odd))).toEqual([]);
  expect(changesOf({ ...draftOf(odd), name: "Moon" })).toEqual({ name: "Moon" });
});

test("what core refuses is at its step, until the user changes that", () => {
  const first = { ...draftOf([look, toNow]), isSaving: true };
  const draft = refused(first, "It wasn’t saved.", [
    { at: "/steps/1/args/place", why: "notThere" },
    { at: "/steps/0/run", why: "brandNewCode" },
    { at: "/name", why: "empty" },
    { at: "", why: "tooLong" },
  ]);
  expect(draft.isSaving).toBe(false);
  expect(draft.problem).toBe("It wasn’t saved.");
  const found = mistakesIn(draft, given);
  expect(found.map(({ step }) => step)).toEqual([
    "name",
    undefined,
    keyOf(draft, 0),
    keyOf(draft, 1),
  ]);
  expect(found.map(({ says: text }) => text)).toEqual([
    "Something is missing here.",
    "The rule is too long.",
    "jmail doesn’t take this.",
    "“place”: this isn’t there any more.",
  ]);
  // A step keeps what is wrong with it when it moves.
  const moved = moveStep(draft, keyOf(draft, 1), "up");
  expect(mistakesIn(moved, given).some(({ step }) => step === keyOf(draft, 1))).toBe(true);
  const fixed = changeStep(draft, keyOf(draft, 1), withArg(toNow, "place", { id: "desk" }));
  expect(mistakesIn(fixed, given).some(({ step }) => step === keyOf(draft, 1))).toBe(false);
});

test("a new rule is not saved once there is something in it", () => {
  const place = { above: ["join"], below: [] };
  const empty = newDraft("home", "message.arrives", place);
  expect(isChanged(empty)).toBe(false);
  expect(says(empty)).toEqual(["Give it a name.", "Add at least one step."]);
  expect(isChanged({ ...empty, name: "School" })).toBe(true);
  const draft = addStep({ ...empty, name: " School " }, "stop");
  expect(contentOf(draft)).toEqual({ name: "School", steps: [{ stop: true }] });
  const begun = newDraft("home", "message.arrives", place, { name: "School", steps: [look] });
  expect(isChanged(begun)).toBe(true);
  expect(addStep(begun, "do").open).toBe(1);
});
