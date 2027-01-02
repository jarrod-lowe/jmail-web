import type { LabelName, Rule, RuleChange, RuleParts, RuleMistake } from "./core";
import { isSame, type Spot as Place } from "./starting";
import { type Given, givenBy, isOwnName, namedIn, nameOf, type Sort, sortOf } from "./words";

/**
 * A rule while the user changes it, and what they can choose. All choices come from what core says that a rule can be
 * made of. What the app doesn't know stays as it is.
 */

export type Step = Rule["steps"][number];

/** A step keeps its key when it moves, so that the page knows it again. */
export interface DraftStep {
  key: number;
  /** An argument that is `undefined` is still to be chosen, and so is a module, an action or a value that is "". */
  step: Step;
}

export interface Draft {
  account: string;
  /** The event that the rule is for. */
  when: string;
  /** The rule as it was when the user began, or nothing if it is a new one. */
  was: Rule | undefined;
  /** Where a new one goes. */
  place?: Place;
  /** The thread with the email that the user started it from. */
  thread?: string | undefined;
  /** What was sent of a new one, if nobody knows whether core made it. */
  sent?: Rule[] | undefined;
  name: string;
  description: string;
  steps: DraftStep[];
  /** The key of the step whose fields show. */
  open: number | undefined;
  /** The key for the next new step. */
  next: number;
  /** The user has tried to save it, so what is empty is a mistake from then on. */
  isTried: boolean;
  isSaving: boolean;
  /** What core says is wrong, until the user changes it. */
  refusals: Refusal[];
  /** Why it wasn't saved. */
  problem: string | undefined;
}

/** What a mistake is in: a step, by its key, the name or the description, or nothing if it is the whole rule. */
type Spot = number | "name" | "description" | undefined;

interface Refusal {
  step: Spot;
  /** The argument that it is about, if it is about one. */
  arg?: string;
  why: string;
}

/** Something that is wrong. */
export interface Mistake {
  step: Spot;
  says: string;
}

/** A value that a step can use. */
export interface Value {
  /** How it is written, such as `message.from`. */
  ref: string;
  /** What gives it, by its name. */
  from: string;
  sort: Sort;
  /** A rule named it, so nobody knows whether it is there. */
  isNamed?: boolean;
}

/** What can be there in place of an argument or a value to compare with. */
export interface Choices {
  /** Those to pick from, as they are written in a step. */
  fixed: unknown[];
  /** Those from the steps above that fit. */
  refs: string[];
  /** What the user can write, if they can. It is "any" if that can be a text and also a number. */
  typed: "text" | "number" | "any" | undefined;
}

type Part = RuleParts["modules"][number];
type Labelled = Given & { labels: LabelName[] };

/** What the user can write in a rule. */
export type Content = Pick<Rule, "name" | "description" | "steps">;

/** What a new rule can have already. An empty step in it is open. */
export type Start = Partial<Content> & Pick<Draft, "thread">;

/** How long core lets these be. It says so only in the document of its API. */
export const LONGEST = { name: 80, description: 500, ownName: 40 };

const NOTHING: Content = { name: "", steps: [] };

export const openDraft = (account: string, was: Rule): Draft => ({
  ...draftOf(account, was.when, was),
  was,
});

/** A rule that the user is making. It can have something in it already, which counts as not saved. */
export const newDraft = (
  account: string,
  when: string,
  place: Place,
  { thread, ...has }: Start = {},
): Draft => {
  const draft = draftOf(account, when, { ...NOTHING, ...has });
  const open = draft.steps.find(({ step }) => step.do === "")?.key;
  return { ...draft, place, thread, open };
};

function draftOf(account: string, when: string, { name, description, steps }: Content): Draft {
  return {
    account,
    when,
    was: undefined,
    name,
    description: description ?? "",
    steps: steps.map((step, key) => ({ key, step })),
    open: undefined,
    next: steps.length,
    isTried: false,
    isSaving: false,
    refusals: [],
    problem: undefined,
  };
}

/** Only what the user changed. What another device changed in the rest meanwhile stays so. */
export function changesOf({
  was: had,
  name,
  description,
  steps,
}: Draft): Pick<RuleChange, keyof Content> {
  const was: Content = had ?? NOTHING;
  const now = steps.map(({ step }) => step);
  return {
    ...(name.trim() !== was.name.trim() && { name: name.trim() }),
    ...(description.trim() !== (was.description ?? "").trim() && {
      description: description.trim(),
    }),
    ...(!isSame(now, was.steps) && { steps: now }),
  };
}

/** The whole of it. */
export const contentOf = ({ name, description, steps }: Draft): Content => ({
  name: name.trim(),
  ...(description.trim() !== "" && { description: description.trim() }),
  steps: steps.map(({ step }) => step),
});

export const isChanged = (draft: Draft) => Object.keys(changesOf(draft)).length > 0;

/** An empty step of each form that the app knows. Core says which forms there are. */
const FRESH = new Map<string, Step>([
  ["run", { run: "", args: {} }],
  ["if", { if: ["", ""] }],
  ["do", { do: "", args: {} }],
  ["stop", { stop: true }],
]);

export const canAdd = (form: string) => FRESH.has(form);

export function addStep(draft: Draft, form: string): Draft {
  const step = FRESH.get(form);
  const { steps, next } = draft;
  return step
    ? { ...draft, steps: [...steps, { key: next, step }], open: next, next: next + 1 }
    : draft;
}

export function dropStep(draft: Draft, key: number): Draft {
  return settled({ ...draft, steps: draft.steps.filter((one) => one.key !== key) }, key);
}

export function moveStep(draft: Draft, key: number, way: "up" | "down"): Draft {
  const nth = draft.steps.findIndex((one) => one.key === key);
  const to = way === "up" ? nth - 1 : nth + 1;
  const one = draft.steps[nth];
  return one && to >= 0 && to < draft.steps.length
    ? { ...draft, steps: draft.steps.toSpliced(nth, 1).toSpliced(to, 0, one) }
    : draft;
}

export function changeStep(draft: Draft, key: number, step: Step): Draft {
  const steps = draft.steps.map((one) => (one.key === key ? { key, step } : one));
  return settled({ ...draft, steps }, key);
}

/** The name or the description, as the user writes it. */
export function changeText(draft: Draft, what: "name" | "description", text: string): Draft {
  return settled({ ...draft, [what]: text }, what);
}

/** Without what core said of something that has changed since. What it said of the whole rule may be over too. */
function settled(draft: Draft, changed: Spot): Draft {
  const refusals = draft.refusals.filter(({ step }) => step !== changed && step !== undefined);
  return { ...draft, refusals, problem: undefined };
}

/** What core said of a rule that it didn't take. Its places count the steps as they were sent. */
export function refused(draft: Draft, problem: string, mistakes: RuleMistake[]): Draft {
  const refusals = mistakes.map(({ at, why = "" }): Refusal => {
    const [, what, nth, ...rest] = at.split("/");
    const step = draft.steps[Number(nth)]?.key;
    if (what === "steps" && nth !== undefined && step !== undefined) {
      const [part, key] = rest;
      const arg = key?.replaceAll("~1", "/").replaceAll("~0", "~");
      return { step, why, ...(part === "args" && arg !== undefined && { arg }) };
    }
    return { step: what === "name" || what === "description" ? what : undefined, why };
  });
  return { ...draft, isSaving: false, isTried: true, refusals, problem };
}

/** The arguments of a step that the rule named itself, in their order. */
export function ownIn(step: Step, given: Given): [name: string, value: unknown][] {
  const part = partOf(step, given);
  const isOwn = (name: string) => !part?.takes.some(({ key }) => key === name);
  return part?.takesOwn
    ? Object.entries(step.args ?? {}).flatMap(([name, value]) =>
        isOwn(name) ? [[name.trimEnd(), value]] : [],
      )
    : [];
}

/**
 * A step with these as the arguments that the rule names. While the user writes a name it can be one that is there
 * already, or start with a digit, which would put it first. Then it has spaces at its end, and can't be saved.
 */
export function withOwn(step: Step, own: [name: string, value: unknown][], given: Given): Step {
  const takes = partOf(step, given)?.takes ?? [];
  const args = new Map(
    Object.entries(step.args ?? {}).filter(([name]) => takes.some(({ key }) => key === name)),
  );
  const taken = new Set(takes.map(({ key }) => key));
  for (const [name, value] of own) {
    let key = /^\d/.test(name) ? `${name} ` : name;
    while (args.has(key) || taken.has(key)) {
      key += " ";
    }
    args.set(key, value);
  }
  return { ...step, args: Object.fromEntries(args) };
}

/** The names of their own that these steps give a value, or use one by, in their order. */
export function ownNames(steps: Step[], given: Given): string[] {
  const all = steps.flatMap((step) => [
    ...ownIn(step, given).map(([name]) => name),
    ...refsIn(step).flatMap((ref) => namedIn(ref, given)?.name ?? []),
  ]);
  return [...new Set(all)].filter(isOwnName);
}

/** Stands at the end of a reference to a value whose name the user still has to write. */
export const isToName = (ref: string) => ref.endsWith(".");

/** The values that the event and the first `nth` of these steps give. One that two steps give is there once. */
export function valuesOver(steps: Step[], nth: number, given: Given): Value[] {
  const { trigger, modules, actions } = given.names;
  const givers = steps
    .slice(0, nth)
    .flatMap(({ run, do: act }) => [
      ...modules.filter(({ id }) => id === run),
      ...actions.filter(({ id }) => id === act),
    ]);
  const all = [{ ...trigger, gives: eventOf(given)?.gives ?? [] }, ...new Set(givers)];
  const own = new Set([...(given.own ?? []), ...ownNames(steps.slice(0, nth), given)]);
  return all.flatMap(({ id, name, gives, ...part }) => [
    ...gives.map((sort) => ({ ref: `${id}.${sort.key}`, from: name, sort })),
    // Any name can be asked for, so the last of these is for one that the user writes.
    ...("givesOwn" in part ? [...own, ""] : []).flatMap((key) => {
      const ref = `${id}.${key}`;
      const sort = namedIn(ref, given) && sortOf(ref, given);
      return sort ? [{ ref, from: name, sort, isNamed: true }] : [];
    }),
  ]);
}

const eventOf = ({ names, when }: Given) => names.events.find(({ id }) => id === when);
const kindOf = (kind: string, { names }: Given) => names.kinds.find((one) => one.kind === kind);

/** Those that an `if` can check. */
export const toCheck = (values: Value[], given: Given) =>
  values.filter(({ sort }) => comparisonsFor(sort, given).length > 0);

/** How a value can be compared. */
export function comparisonsFor({ kind }: Sort, given: Given) {
  const all = kindOf(kind, given)?.compare ?? [];
  return given.names.comparisons.filter(({ id }) => all.includes(id));
}

/** The modules or the actions for the event of the rule. */
export function partsFor(form: "run" | "do", given: Given): Part[] {
  const event = eventOf(given);
  const [all, ids] =
    form === "run" ? [given.names.modules, event?.modules] : [given.names.actions, event?.actions];
  return all.filter(({ id }) => ids?.includes(id));
}

/** What a step runs or does, if the app knows it. */
export const partOf = ({ run, do: act }: Step, { names }: Given): Part | undefined =>
  run === undefined
    ? names.actions.find(({ id }) => id === act)
    : names.modules.find(({ id }) => id === run);

/** What one of these is compared with, which for a list is what is in it. */
export function eachOf(sort: Sort, given: Given): Sort {
  const listOf = kindOf(sort.kind, given)?.listOf;
  return listOf === undefined ? sort : { ...sort, kind: listOf };
}

/** What can be written for something of this sort, as its kind says. */
export function choicesFor(sort: Sort, values: Value[], given: Labelled): Choices {
  const kind = kindOf(sort.kind, given);
  const { as, ids = [], of } = kind?.written ?? {};
  const own = of === "label" ? given.labels : [];
  const here = of === "thread" && given.thread !== undefined ? [{ id: given.thread }] : [];
  const fixed: Record<string, unknown[]> = {
    yesNo: [true, false],
    choice: sort.values?.map(({ value }) => value) ?? [],
    id: [...ids, ...own, ...here].map(({ id }) => ({ id })),
    any: [true, false, ...[...ids, ...own].map(({ id }) => ({ id }))],
  };
  return {
    fixed: fixed[as ?? ""] ?? [],
    refs: values.filter((one) => fits(one.sort, sort, given)).map(({ ref }) => ref),
    typed: as === "text" || as === "number" || as === "any" ? as : undefined,
  };
}

/** Whether the app can offer anything for this sort. */
export const canChoose = ({ kind }: Sort, given: Given): boolean =>
  kindOf(kind, given) !== undefined;

/** Whether a value can be used where another sort is wanted. For a choice it can't be anything else than what is wanted. */
function fits(got: Sort, wanted: Sort, given: Given): boolean {
  const isKind = kindOf(wanted.kind, given)?.refs.includes(got.kind) ?? false;
  const can = (value: string) => wanted.values?.some((one) => one.value === value);
  return isKind && (!wanted.values || !got.values || got.values.every(({ value }) => can(value)));
}

/**
 * A step with another module or action. It keeps the arguments that this one takes too. One that only one value above
 * can be gets that.
 */
export function withPart(step: Step, id: string, values: Value[], given: Given): Step {
  const before = partOf(step, given);
  const next: Step = step.run === undefined ? { do: id } : { run: id };
  const args: Record<string, unknown> = {};
  for (const sort of partOf(next, given)?.takes ?? []) {
    const { key, kind, needed } = sort;
    const had = before?.takes.some((one) => one.key === key && one.kind === kind);
    const has = had ? step.args?.[key] : undefined;
    const [only, ...others] = values.filter((one) => !one.isNamed && fits(one.sort, sort, given));
    if (has !== undefined) {
      args[key] = has;
    } else if (needed) {
      args[key] = only && others.length === 0 ? { ref: only.ref } : undefined;
    }
  }
  return { ...next, args };
}

export const withArg = (step: Step, key: string, value: unknown): Step => ({
  ...step,
  args: { ...step.args, [key]: value },
});

export function withoutArg(step: Step, key: string): Step {
  const { [key]: _gone, ...args } = step.args ?? {};
  return { ...step, args };
}

/** An `if` that checks another value. How it compares stays only if that one is of the same sort. */
export function withRef(step: Step, ref: string, values: Value[], given: Given): Step {
  const [had, how, compared] = step.if ?? [];
  const before = typeof had === "string" ? sortOf(had, given) : undefined;
  const isNamed = namedIn(ref, given) !== undefined;
  const now = isNamed ? sortOf(ref, given) : values.find((one) => one.ref === ref)?.sort;
  if (!now) {
    return step;
  }
  if (before?.kind === now.kind && isSameList(before.values, now.values)) {
    return { if: [ref, how, ...(compared === undefined ? [] : [compared])] };
  }
  return withHow({ if: [ref, ""] }, comparisonsFor(now, given)[0]?.id ?? "", given);
}

const isSameList = (some: Sort["values"], others: Sort["values"]) =>
  JSON.stringify(some?.map(({ value }) => value)) ===
  JSON.stringify(others?.map(({ value }) => value));

export function withHow(step: Step, how: string, { names }: Given): Step {
  const [ref, , compared] = step.if ?? [];
  const takes = names.comparisons.find(({ id }) => id === how)?.takesValues;
  return { if: [ref, how, ...(takes ? [compared ?? []] : [])] };
}

export const withValues = ({ if: [ref, how] = [] }: Step, values: unknown[]): Step => ({
  if: [ref, how, values],
});

/** What an `if` compares with. */
export const comparedIn = ({ if: [, , values] = [] }: Step): unknown[] | undefined =>
  Array.isArray(values) ? values : undefined;

/** What only the app finds wrong, if the user saves the draft as it is. */
export const gapsOf = (draft: Draft, given: Given) =>
  mistakesIn({ ...draft, isTried: true, refusals: [] }, given);

/** All that is wrong, in the order of the page. What is only empty counts once the user has tried to save. */
export function mistakesIn(draft: Draft, given: Given): Mistake[] {
  const { name, steps, isTried, refusals } = draft;
  const ofCore = (wanted: Spot): Mistake[] =>
    refusals
      .filter(({ step }) => step === wanted)
      .map(({ arg, why }) => {
        const key = steps.find((one) => one.key === wanted)?.step;
        const sort = key && partOf(key, given)?.takes.find((one) => one.key === arg);
        const says = wanted === undefined ? (WHOLE[why] ?? OTHER) : (WHY[why] ?? OTHER);
        const own = key && ownIn(key, given).some(([one]) => one === arg) ? arg : undefined;
        const called = sort?.name ?? own;
        return {
          step: wanted,
          says: called === undefined ? says : `“${called}”: ${lower(says)}`,
        };
      });
  const nameless = isTried && name.trim() === "";
  return [
    ...(nameless ? [{ step: "name" as const, says: "Give it a name." }] : ofCore("name")),
    ...ofCore("description"),
    ...(isTried && steps.length === 0
      ? [{ step: undefined, says: "Add at least one step." }]
      : ofCore(undefined)),
    ...steps.flatMap(({ key, step }, nth) => {
      const own = [
        ...(isTried ? gapsIn(step, given) : []),
        ...strayIn(
          step,
          steps.slice(0, nth).map((one) => one.step),
          given,
        ),
      ];
      return own.length > 0 ? own.map((says) => ({ step: key, says })) : ofCore(key);
    }),
  ];
}

/** What is still empty in a step. */
function gapsIn(step: Step, given: Given): string[] {
  const isUnnamed = refsIn(step).some((ref) => isToName(ref) && namedIn(ref, given));
  const nameless = isUnnamed ? ["Write the name of the value."] : [];
  if (step.if) {
    const values = comparedIn(step);
    const isEmpty = values?.length === 0;
    if (step.if[0] === "") {
      return ["Choose a value to check."];
    }
    if (isEmpty) {
      return [...nameless, "Add something to compare it with."];
    }
    return [...nameless, ...(hasNoNumber(step, given) ? ["Compare it with a number."] : [])];
  }
  if (step.run === "" || step.do === "") {
    return [step.run === "" ? "Choose what to run." : "Choose an action."];
  }
  const part = partOf(step, given);
  const { args = {} } = step;
  const own = ownIn(step, given).flatMap(([name, value]) =>
    name === ""
      ? ["Give the value a name."]
      : value === undefined || value === ""
        ? [`Say what “${name}” is.`]
        : [],
  );
  const gaps = (part?.takes ?? []).flatMap((sort) => {
    const isOpen = args[sort.key] === undefined || args[sort.key] === "";
    if (!isOpen || !(sort.needed || sort.key in args)) {
      return [];
    }
    const isWritten = ["text", "number"].includes(kindOf(sort.kind, given)?.written?.as ?? "");
    return [`${isWritten ? "Fill in" : "Choose"} the ${sort.name}.`];
  });
  const hasAny = part?.takes.some(({ key, needed }) => !needed && key in args);
  const all = [...new Set([...gaps, ...own, ...nameless])];
  return part?.needsAny && !hasAny ? [...all, "Set at least one thing."] : all;
}

/** Whether what the user wrote to compare a number with isn't one. It stays in the draft, so that Save can say so. */
function hasNoNumber(step: Step, given: Given): boolean {
  const [ref] = step.if ?? [];
  const sort = typeof ref === "string" ? sortOf(ref, given) : undefined;
  const as = sort && kindOf(eachOf(sort, given).kind, given)?.written?.as;
  const isWrong = (one: unknown) =>
    Number.isNaN(one) || (as === "number" && typeof one === "string");
  return comparedIn(step)?.some(isWrong) === true;
}

/** The references in a step. */
function refsIn(step: Step): string[] {
  const written = step.if
    ? [{ ref: step.if[0] }, ...(comparedIn(step) ?? [])]
    : Object.values(step.args ?? {});
  return written.flatMap((one) => {
    const ref = typeof one === "object" && one !== null && "ref" in one ? one.ref : undefined;
    return typeof ref === "string" && ref !== "" ? [ref] : [];
  });
}

/** The values in a step that no step above it gives, and the names that none can have. */
function strayIn(step: Step, above: Step[], given: Given): string[] {
  const own = ownIn(step, given).map(([name]) => name);
  const kind = partOf(step, given)?.takesOwn?.kind;
  const twice = own.filter((name, nth) => name !== "" && own.indexOf(name) !== nth);
  const refs = refsIn(step).filter((ref) => !isGiven(ref, above, given));
  return [
    ...new Set([
      ...own.flatMap((name) => (kind === undefined ? [] : nameProblem(name, kind, given))),
      ...twice.map((name) => `There are two values called “${name}”.`),
      ...refs.flatMap((ref) => {
        const named = isGiven(`${ref.split(".")[0]}.`, above, given) && namedIn(ref, given);
        return named
          ? nameProblem(named.name, named.kind, given)
          : [`No step above it gives “${nameOf(ref, given)}”.`];
      }),
    ]),
  ];
}

/** Why a rule can't name a value so, if it can't. */
function nameProblem(name: string, wanted: string, { names }: Given): string[] {
  const isTaken = [...names.modules, ...names.actions].some(
    ({ takesOwn }) => takesOwn?.kind === wanted && takesOwn.notNamed.includes(name),
  );
  if (isTaken) {
    return [`“${name}” can’t be the name of a value that you add.`];
  }
  return name === "" || isOwnName(name)
    ? []
    : [
        `“${name}” can’t be a name. It has to be letters and digits, and start with a small letter.`,
      ];
}

/** Whether something above gives a value, or may do so for all that the app knows. */
export function isGiven(ref: string, above: Step[], given: Given): boolean {
  const [of = ""] = ref.split(".");
  const isThere = of === given.names.trigger.id || above.some((one) => (one.run ?? one.do) === of);
  return isThere && givenBy(ref, given) !== "nothing";
}

const OTHER = "jmail doesn’t take this.";
/** What the codes of core mean. There can be others. */
const WHY: Record<string, string> = {
  empty: "Something is missing here.",
  missing: "Something is missing here.",
  malformed: "This isn’t written as jmail needs it.",
  notThere: "This isn’t there any more.",
  tooLong: "This is too long.",
  tooMany: "There are too many of these.",
  unknownValue: "No step above it gives this.",
  wrongKind: "This doesn’t fit here.",
};
const WHOLE: Record<string, string> = { ...WHY, tooLong: "The rule is too long." };

const lower = (text: string) => text.replace(/^./, (first) => first.toLowerCase());
