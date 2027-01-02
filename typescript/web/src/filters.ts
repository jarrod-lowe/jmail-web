import { LONGEST_SEARCH, type Person, type SearchQuery } from "./core";
import type { OwnLabel } from "./labels";
import { isOwnLabel, placeName } from "./lists";
import { shownName } from "./names";

/** What a search is for: words, and what the email has to be as well. */
export interface Wanted {
  text: string;
  filters: Filters;
}

/** An empty one, or `false`, doesn't count. An email has to fit all the others. */
export interface Filters {
  /** It is from any of these. */
  from: Person[];
  when: When | undefined;
  /** Its thread is in any of these. */
  places: string[];
  /** Its thread has all of these, by their IDs. */
  labels: string[];
  unseen: boolean;
  flagged: boolean;
}

/** A time that ends now, or days as `2026-12-31`, which both count. */
export type When = { last: Last } | { from?: string; to?: string };
export const LASTS = ["7 days", "30 days", "12 months"] as const;
export type Last = (typeof LASTS)[number];

export const NO_FILTERS: Filters = {
  from: [],
  when: undefined,
  places: [],
  labels: [],
  unseen: false,
  flagged: false,
};

/** The most that core takes of senders, and of labels. */
export const MOST_CHOSEN = 10;
const LONGEST_ADDRESS = 1_000;
/** Core takes no time before 1970, wherever the device is, and the year has to have four digits. */
export const FIRST_DAY = "1970-01-02";
export const LAST_DAY = "9998-12-31";

/** Whether core would take it. Without a sender it has to have words. */
export const isSearchable = ({ text, filters }: Wanted): boolean =>
  (text.trim() !== "" || filters.from.length > 0) && text.length <= LONGEST_SEARCH;

/** What sets one person from another. */
export const personKey = ({ kind, value }: Person) => `${kind} ${value}`;

/** What sets one search from another. */
export const keyOf = ({ text, filters }: Wanted): string =>
  JSON.stringify([text, ...partsOf(filters)]);
/** How many kinds of filter are set. */
export const countSet = ({ from, when, places, labels, unseen, flagged }: Filters): number =>
  [from.length > 0, when, places.length > 0, labels.length > 0, unseen, flagged].filter(Boolean)
    .length;
export const isSet = (filters: Filters): boolean => countSet(filters) > 0;

function partsOf({ from, when, places, labels, unseen, flagged }: Filters): unknown[] {
  const { last, from: first, to } = { last: null, from: null, to: null, ...when };
  return [
    from.map(personKey).toSorted(),
    [last, first, to],
    places.toSorted(),
    labels.toSorted(),
    unseen,
    flagged,
  ];
}

/** What to send to core. `labels` are those of the account, as core would refuse another. */
export function queryOf(
  { text, filters }: Wanted,
  labels: ReadonlySet<string>,
  now: Date,
): SearchQuery {
  const { from, when, places, unseen, flagged } = filters;
  const own = filters.labels.filter((id) => labels.has(id));
  const those = {
    ...(from.length > 0 && { from: from.map(({ kind, value }) => ({ kind, value })) }),
    ...(when && timesOf(when, now)),
    ...(places.length > 0 && { places }),
    ...(own.length > 0 && { labels: own }),
    ...(unseen && { unseen }),
    ...(flagged && { flagged }),
  };
  return { ...(text !== "" && { text }), ...(Object.keys(those).length > 0 && { filters: those }) };
}

/** The times that core needs, from days where the device is. A day can have 23 or 25 hours. */
function timesOf(when: When, now: Date): { since?: string; before?: string } {
  if ("last" in when) {
    const since = new Date(now);
    if (when.last === "12 months") {
      since.setFullYear(now.getFullYear() - 1);
    } else {
      since.setDate(now.getDate() - Number.parseInt(when.last, 10));
    }
    return { since: since.toISOString() };
  }
  const { from, to } = when;
  return {
    ...(from !== undefined && { since: startOf(from).toISOString() }),
    ...(to !== undefined && { before: startOf(to, 1).toISOString() }),
  };
}

/** When a day starts where the device is, or one that is `later` by some days. */
function startOf(day: string, later = 0): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date + later);
}

/** Why these days can't be searched, and which one is wrong, or nothing if they can. An empty one doesn't count. */
export function datesProblem(
  from: string,
  to: string,
): { which: "from" | "to"; says: string } | undefined {
  if (isWrong(from) || isWrong(to)) {
    return { which: isWrong(from) ? "from" : "to", says: "jmail can’t search by that date." };
  }
  return from !== "" && to !== "" && to < from
    ? { which: "to", says: "The last day is before the first." }
    : undefined;
}

const isWrong = (day: string) => day !== "" && !isDay(day);

function isDay(day: string): boolean {
  const at = /^\d{4}-\d\d-\d\d$/.test(day) ? new Date(`${day}T00:00:00Z`) : undefined;
  return (
    at !== undefined &&
    !Number.isNaN(at.getTime()) &&
    at.toISOString().startsWith(day) &&
    day >= FIRST_DAY &&
    day <= LAST_DAY
  );
}

/** The one whole email address in what the user typed, as core keeps it, or nothing if there is none. */
export function addressIn(typed: string): string | undefined {
  const [, name, domain] =
    /^([^\s@<>,;:"]+)@([^\s@<>,;:"/?#\\]+\.[^\s@<>,;:"/?#\\]+)$/.exec(typed.trim()) ?? [];
  // It writes a name in other letters as mail does.
  const host = domain === undefined ? undefined : URL.parse(`https://${domain}`)?.hostname;
  const address = name === undefined || !host ? undefined : `${name.toLowerCase()}@${host}`;
  return address !== undefined && address.length <= LONGEST_ADDRESS ? address : undefined;
}

/** Those of these accounts to search. A label is of one account, so no other has what has to have it. */
export function accountsFor<T extends { id: string; labels: OwnLabel[] }>(
  filters: Filters,
  accounts: T[],
): T[] {
  const { labels } = withoutGone(filters, accounts);
  return accounts.filter((account) => labels.every((id) => hasLabel(account, id)));
}

/** The filters without the labels that aren't there any more. */
export function withoutGone(filters: Filters, accounts: { labels: OwnLabel[] }[]): Filters {
  const labels = filters.labels.filter((id) => accounts.some((account) => hasLabel(account, id)));
  return labels.length === filters.labels.length ? filters : { ...filters, labels };
}

const hasLabel = ({ labels }: { labels: OwnLabel[] }, id: string) =>
  labels.some((label) => label.id === id);

/** What the buttons say, or nothing for one that isn't set. */
export const saysPeople = ([first, ...others]: Person[]): string | undefined =>
  first && (others.length > 0 ? `${others.length + 1} people` : shownName(first));
export const saysPlaces = (places: string[]): string | undefined =>
  some(
    places.map((id) => placeName(id) ?? id),
    "or",
    "places",
  );
export const saysLabelled = (names: string[]): string | undefined => some(names, "and", "labels");

const some = (names: string[], word: string, what: string) =>
  names.length > 2 ? `${names.length} ${what}` : names.join(` ${word} `) || undefined;

export function saysWhen(when: When | undefined, language?: string): string | undefined {
  if (!when) {
    return undefined;
  }
  if ("last" in when) {
    return saysLast(when.last);
  }
  const format = new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const { from, to } = when;
  if (from !== undefined && to !== undefined) {
    return format.formatRange(startOf(from), startOf(to));
  }
  return from === undefined
    ? to && `Until ${format.format(startOf(to))}`
    : `Since ${format.format(startOf(from))}`;
}

export const saysLast = (last: Last) => `Last ${last}`;

/** What the tab kept of a search, if it is one. Anything may be there. Before there were filters, it was the text. */
export function readWanted(value: unknown): Wanted | undefined {
  const { text, filters } =
    typeof value === "string" ? { text: value, filters: NO_FILTERS } : fields(value);
  const { from, when, places, labels, unseen, flagged } = fields(filters);
  if (
    typeof text !== "string" ||
    !isListOf(from, isPerson) ||
    from.length > MOST_CHOSEN ||
    !isListOf(places, isPlace) ||
    !isListOf(labels, isLabel) ||
    labels.length > MOST_CHOSEN ||
    !(when === undefined || isWhen(when)) ||
    typeof unseen !== "boolean" ||
    typeof flagged !== "boolean"
  ) {
    return undefined;
  }
  const wanted = { text, filters: { from, when, places, labels, unseen, flagged } };
  return isSearchable(wanted) ? wanted : undefined;
}

function isPerson(value: unknown): value is Person {
  const { kind, value: address, name } = fields(value);
  return (
    typeof kind === "string" &&
    typeof address === "string" &&
    address !== "" &&
    address.length <= LONGEST_ADDRESS &&
    (name === undefined || typeof name === "string")
  );
}

function isWhen(value: unknown): value is When {
  const { last, from, to } = fields(value);
  if (last !== undefined) {
    return LASTS.some((one) => one === last);
  }
  const [first = "", second = ""] = [from, to].map((day) => (day === undefined ? "" : day));
  return (
    typeof first === "string" &&
    typeof second === "string" &&
    first + second !== "" &&
    datesProblem(first, second) === undefined
  );
}

const isPlace = (value: unknown): value is string =>
  typeof value === "string" && /^\w{1,32}$/.test(value);
const isLabel = (value: unknown): value is string => typeof value === "string" && isOwnLabel(value);

function isListOf<T>(value: unknown, isOne: (one: unknown) => one is T): value is T[] {
  return Array.isArray(value) && value.every(isOne);
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}
