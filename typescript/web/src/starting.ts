import type { AccountRules, DefaultRule, Rule, StartingRules } from "./core";

/** How the rules of an account differ from the starting rules, which are what a new account gets. */

type Lists = AccountRules["lists"];
type Steps = Rule["steps"];

/** Where a rule was in its list, or is to be, by the IDs of those around it. The nearest is first. */
export interface Spot {
  above: string[];
  below: string[];
}

/** Where a rule goes that has this many of them over it. */
export const spotAt = (rules: Pick<Rule, "id">[], nth: number): Spot => {
  const ids = rules.map(({ id }) => id);
  return { above: ids.slice(0, nth).toReversed(), below: ids.slice(nth) };
};

/** How many of these are over that spot. Some that were around it may have gone or moved. */
export function nthAt(rules: Pick<Rule, "id">[], { above, below }: Spot): number {
  const ids = rules.map(({ id }) => id);
  const over = above.find((id) => ids.includes(id));
  const under = below.find((id) => ids.includes(id));
  if (over !== undefined) {
    return ids.indexOf(over) + 1;
  }
  return under === undefined ? ids.length : ids.indexOf(under);
}

const LONGEST_ID = 40;

/** An ID for a rule with this name, as core wants them, which is none of those. */
export function idFor(name: string, taken: ReadonlySet<string>): string {
  const plain = name
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+/, "");
  const cut = (most: number) => plain.slice(0, most).replace(/-+$/, "") || "rule";
  let id = cut(LONGEST_ID);
  for (let nth = 2; taken.has(id); nth += 1) {
    id = `${cut(LONGEST_ID - `-${nth}`.length)}-${nth}`;
  }
  return id;
}

/** The steps of the starting rule that a rule is a copy of, if the rule has others. */
export interface Offer {
  now: DefaultRule;
  /** It has changed since the rule was copied from it or compared with it. */
  isNew: boolean;
  /** The user changed the steps of the version that they had. */
  isEdited: boolean;
}

const startingOf = ({ lists }: StartingRules) => lists.flatMap(({ rules }) => rules);

/** A rule that has the newest steps already is offered nothing, whatever version core has noted for it. */
export function offerFor({ from, steps }: Rule, starting: StartingRules): Offer | undefined {
  const now = startingOf(starting).find(({ id }) => id === from?.id);
  return from && now && !isSame(steps, now.steps)
    ? { now, isNew: from.rev < now.rev, isEdited: from.edited }
    : undefined;
}

/** The starting rules that no rule of the account is a copy of. Core can't say whether the user deleted one or never had it. */
export function missingFrom(lists: Lists, starting: StartingRules): DefaultRule[] {
  const copied = new Set(lists.flatMap(({ rules }) => rules.map(({ from }) => from?.id)));
  return startingOf(starting).filter(({ id }) => !copied.has(id));
}

/** A copy of a starting rule for an account. Its ID is another if a rule of the account has that one. */
export function newCopy({ rev, ...rule }: DefaultRule, lists: Lists): Rule {
  const taken = new Set(lists.flatMap(({ rules }) => rules.map(({ id }) => id)));
  let id = rule.id;
  for (let nth = 2; taken.has(id); nth += 1) {
    id = `${rule.id}-${nth}`;
  }
  return { ...rule, id, enabled: true, from: { id: rule.id, rev, edited: false } };
}

/** Where a new account has a starting rule, by the account's copies of those around it. */
export function spotFor({ id, when }: DefaultRule, lists: Lists, starting: StartingRules): Spot {
  const order = starting.lists.find((list) => list.when === when)?.rules.map((one) => one.id) ?? [];
  const mine = lists.find((list) => list.when === when)?.rules ?? [];
  const copies = (ids: string[]) =>
    ids.flatMap((one) => mine.find(({ from }) => from?.id === one)?.id ?? []);
  const nth = order.indexOf(id);
  return { above: copies(order.slice(0, nth).toReversed()), below: copies(order.slice(nth + 1)) };
}

/** Which steps of each aren't in the other, in the same order, by their numbers from 0. */
export function differing(mine: Steps, other: Steps): [Set<number>, Set<number>] {
  const [here, there] = [mine.map(written), other.map(written)];
  /** How many steps are the same from these two on, at the most. */
  const same = (nth: number, place: number): number => counts[nth]?.[place] ?? 0;
  const counts: number[][] = here.map(() => []);
  for (let nth = here.length - 1; nth >= 0; nth -= 1) {
    for (let place = there.length - 1; place >= 0; place -= 1) {
      (counts[nth] ??= [])[place] =
        here[nth] === there[place]
          ? same(nth + 1, place + 1) + 1
          : Math.max(same(nth + 1, place), same(nth, place + 1));
    }
  }
  const only: [Set<number>, Set<number>] = [new Set(here.keys()), new Set(there.keys())];
  for (let [nth, place] = [0, 0]; nth < here.length && place < there.length;) {
    if (here[nth] === there[place]) {
      only[0].delete(nth++);
      only[1].delete(place++);
    } else if (same(nth + 1, place) >= same(nth, place + 1)) {
      nth += 1;
    } else {
      place += 1;
    }
  }
  return only;
}

export const isSame = (mine: Steps, other: Steps) =>
  JSON.stringify(mine.map(written)) === JSON.stringify(other.map(written));

/** A step as text, in which the order of its keys makes no difference. Core compares them so too. */
const written = (step: unknown): string =>
  JSON.stringify(step, (_key, value: unknown) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );
