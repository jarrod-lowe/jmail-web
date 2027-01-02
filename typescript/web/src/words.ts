import type { LabelName, RuleParts } from "./core";

/**
 * Words for the page of the rules. They say what the steps of a rule say, one by one, and nothing that the app worked
 * out. The names come from core, in the language of the page, and the app has none of its own.
 */

/** A part of what a step says. */
export interface Part {
  /** A `name` stands out, and a `word` only joins the others. */
  as: "name" | "word" | "value";
  text: string;
}

/** One step of a rule, as a line. */
export interface Line {
  kind: string | undefined;
  parts: Part[];
}

/** What it takes to say a step. */
interface Given {
  names: RuleParts;
  /** The event that the rule is for. */
  when: string;
  labels: LabelName[];
}

/** What core says of a value or an argument. */
type Sort = Pick<RuleParts["modules"][number]["takes"][number], "key" | "name" | "kind" | "values">;

const UNKNOWN = "something that this app doesn’t know";
const ONLY_UNKNOWN: Part[] = [
  { as: "value", text: UNKNOWN.replace(/^./, (first) => first.toUpperCase()) },
];

const byId = <T extends { id: string }>(all: T[], wanted: string) =>
  all.find(({ id }) => id === wanted);

export const eventName = (when: string, { events }: RuleParts) =>
  byId(events, when)?.name ?? `When ${UNKNOWN} happens`;

/** What a step says. Core can have steps that the app doesn't know, and then the line says that. */
export function lineOf(step: unknown, given: Given): Line {
  const { modules, actions, steps } = given.names;
  const { run, do: act, if: test, stop, args } = fields(step);
  const kindOf = (id: string) => byId(steps, id)?.name;
  if (typeof run === "string") {
    return { kind: kindOf("run"), parts: saysPart(byId(modules, run), args, given) };
  }
  if (typeof act === "string") {
    return { kind: kindOf("do"), parts: saysPart(byId(actions, act), args, given) };
  }
  if (stop === true) {
    const text = "No rule below it in this list runs";
    return { kind: kindOf("stop"), parts: [{ as: "value", text }] };
  }
  const asks: unknown[] = Array.isArray(test) ? test : [];
  const [ref, how, values = []] = asks;
  if (typeof ref === "string" && typeof how === "string" && Array.isArray(values)) {
    return { kind: kindOf("if"), parts: saysTest(ref, how, values, given) };
  }
  return { kind: undefined, parts: [{ as: "value", text: `A step with ${UNKNOWN}` }] };
}

/** What a module is asked, or what an action does. */
function saysPart(
  part: RuleParts["modules"][number] | undefined,
  args: unknown,
  given: Given,
): Part[] {
  if (!part) {
    return ONLY_UNKNOWN;
  }
  const takes = Object.entries(fields(args)).flatMap(([key, value], nth): Part[] => {
    const sort =
      part.takes.find((one) => one.key === key) ?? ownSort(key, part.takesOwn?.kind, given);
    return [
      { as: "word", text: `${nth > 0 ? ", " : " "}${sort?.name ?? UNKNOWN}: ` },
      { as: "value", text: valueOf(value, sort, given) },
    ];
  });
  return [{ as: "name", text: part.name }, ...takes];
}

function saysTest(ref: string, how: string, values: unknown[], given: Given): Part[] {
  const asked = refOf(ref, given);
  const compares = byId(given.names.comparisons, how);
  if (!asked || !compares) {
    return ONLY_UNKNOWN;
  }
  return [
    { as: "name", text: asked.path },
    { as: "word", text: ` ${compares.name}${values.length > 0 ? " " : ""}` },
    ...values.flatMap((value, nth): Part[] => [
      ...(nth > 0 ? [{ as: "word" as const, text: " or " }] : []),
      { as: "name", text: valueOf(value, asked.sort, given) },
    ]),
  ];
}

/** How core writes a name that a rule can choose. */
const OWN_NAME = /^[a-z][A-Za-z0-9]{0,39}$/;

/**
 * An argument or a value whose name a rule chose, such as `what` in `timer.what`. It shows under that name, as nobody has
 * another. `kind` is what core says that such ones are here, if there can be any.
 */
function ownSort(key = "", kind: string | undefined, { names }: Given): Sort | undefined {
  const isTaken = [...names.modules, ...names.actions].some(
    ({ takesOwn }) => takesOwn?.kind === kind && takesOwn?.notNamed.includes(key),
  );
  return kind !== undefined && OWN_NAME.test(key) && !isTaken
    ? { key, name: key, kind }
    : undefined;
}

/** A value of the event, or of a step above. `findThread.youWrote` is "Find thread › you wrote". */
function refOf(ref: string, given: Given): { path: string; sort: Sort } | undefined {
  const { names, when } = given;
  const [of = "", key] = ref.split(".");
  const { trigger, events, modules, actions } = names;
  const part = of === trigger.id ? undefined : (byId(modules, of) ?? byId(actions, of));
  const giver = of === trigger.id ? trigger : part;
  const gives = part?.gives ?? byId(events, when)?.gives;
  const sort = gives?.find((one) => one.key === key) ?? ownSort(key, part?.givesOwn, given);
  return giver && sort && { path: `${giver.name} › ${sort.name}`, sort };
}

/** What is given to an argument, or compared with a value. */
function valueOf(value: unknown, sort: Sort | undefined, given: Given): string {
  const { ref, id } = fields(value);
  if (typeof ref === "string") {
    return refOf(ref, given)?.path ?? UNKNOWN;
  }
  if (!sort) {
    return UNKNOWN;
  }
  if (typeof value === "string") {
    if (sort.values) {
      return sort.values.find((one) => one.value === value)?.name ?? UNKNOWN;
    }
    return value === "" ? "(empty)" : value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  const { kinds } = given.names;
  const kind = kinds.find((one) => one.kind === sort.kind);
  // A list is compared with one of what is in it.
  const written = kind?.written ?? kinds.find((one) => one.kind === kind?.listOf)?.written;
  if (typeof value === "boolean") {
    return written?.[value ? "yes" : "no"] ?? UNKNOWN;
  }
  const picked = typeof id === "string" ? byId(written?.ids ?? [], id)?.name : undefined;
  if (picked !== undefined || typeof id !== "string") {
    return picked ?? UNKNOWN;
  }
  // An ID means nothing to people, so one that has no name isn't shown.
  if (written?.of === "label") {
    return byId(given.labels, id)?.name ?? "a label that isn’t there";
  }
  // The ID of a thread is long, and nothing says what the thread is about.
  return written?.of === "thread" ? "one certain thread" : UNKNOWN;
}

/** Why a rule doesn't run, by what core calls it. */
export const saysProblem = (problem: string) =>
  problem === "labelDeleted"
    ? "Uses a label that was deleted, so it doesn’t run"
    : "Something is wrong with this rule, so it doesn’t run";

function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}
