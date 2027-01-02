import type { AccountRules, Message } from "./core";
import {
  comparisonsFor,
  LONGEST,
  type Start,
  type Step,
  valuesOver,
  withPart,
  withRef,
  withValues,
} from "./draft";
import { shownName, visible } from "./names";
import { type Spot, spotAt } from "./starting";
import { type Given, valueOf } from "./words";

/**
 * What a rule can check of a message that is there, and the rule that begins with it. Core works out what a message has
 * once it arrives, and the app says the same of it here. The names and how each is compared come from core.
 */

/** The event, the module and the action that it takes, by what core calls them. */
const ARRIVES = "message.arrives";
const LOOKS = "message";
const JOINS = "joinThread";

type Known = Omit<Given, "when">;

/** Something that a message has, and the step that checks it. */
export interface Fact {
  /** What core calls it, such as `senderKind`. */
  key: string;
  name: string;
  how: string;
  value: string;
  step: Step;
}

/** All of them, in the order that the user sees them. One that core doesn't say a rule can check isn't there. */
export function factsOf(message: Message, known: Known): Fact[] {
  const given = { ...known, when: ARRIVES };
  const values = valuesOver([look(given)], 1, given);
  return valuesIn(message).flatMap(([key, value]) => {
    const ref = `${LOOKS}.${key}`;
    const sort = values.find((one) => one.ref === ref)?.sort;
    const [how] = sort ? comparisonsFor(sort, given) : [];
    const isKnown = !sort?.values || sort.values.some((one) => one.value === value);
    if (!sort || !how?.takesValues || !isKnown || value.length > given.names.limits.text) {
      return [];
    }
    const step = withValues(withRef({ if: ["", ""] }, ref, values, given), [value]);
    return [{ key, name: sort.name, how: how.name, value: valueOf(value, sort, given), step }];
  });
}

/** What the module for a message gives, by its key. */
function valuesIn({
  participants,
  senderVerified,
  senderKind,
  title,
}: Message): (readonly [string, string])[] {
  const senders = participants.filter(({ role }) => role === "from");
  const [sender] = senders;
  // Core is as strict: with several senders, nobody knows which of them it was.
  const isSure = senderVerified === "yes" && senders.length === 1;
  // Core goes by who owns a domain, and lists those above this one too. It always has this one.
  const domain = sender?.kind === "email" ? /[^@]+$/.exec(sender.value)?.[0] : undefined;
  const to = participants.filter(({ role }) => role !== "from").map(({ value }) => value);
  return [
    ...(sender ? [[isSure ? "from" : "claimedFrom", sender.value] as const] : []),
    ...(domain === undefined ? [] : [[isSure ? "domains" : "claimedDomains", domain] as const]),
    ...[...new Set(to)].map((value) => ["to", value] as const),
    ...(visible(title) ? [["subject", title] as const] : []),
    ["senderKind", senderKind],
  ];
}

const look = (given: Given) =>
  withPart({ run: "", args: {} }, LOOKS, valuesOver([], 0, given), given);

/** The rule that checks these things of a message. What it does is for the user to choose. */
export function beginFrom(
  message: Message,
  thread: string,
  facts: Fact[],
  lists: AccountRules["lists"],
  known: Known,
): { when: string; place: Spot; has: Start } {
  const rules = lists.find(({ when }) => when === ARRIVES)?.rules ?? [];
  // A rule over that one can't label or move the thread, as the message isn't in one yet.
  const joins = rules.findLastIndex(({ steps }) => steps.some((step) => step.do === JOINS));
  const sender = message.participants.find(({ role }) => role === "from");
  const given = { ...known, when: ARRIVES };
  return {
    when: ARRIVES,
    place: spotAt(rules, joins < 0 ? rules.length : joins + 1),
    has: {
      name: sender ? cut(shownName(sender)) : "",
      steps: [look(given), ...facts.map(({ step }) => step), { do: "", args: {} }],
      thread,
    },
  };
}

/** As much of a name as fits, with no half of a character at its end. */
const cut = (name: string) => name.slice(0, LONGEST.name).replace(/[\uD800-\uDBFF]$/, "");
