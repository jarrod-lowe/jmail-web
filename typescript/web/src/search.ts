import type { SearchQuery, SearchResults } from "./core";
import { shortTime } from "./dates";
import type { Wanted } from "./filters";

/** A search that the user asked for, as core answered it. Only they can ask again, as each one costs. */
export interface Search {
  wanted: Wanted;
  /** Each has another. Asking again for the same leaves it. */
  nth: number;
  /** By the account. */
  found: Record<string, Found>;
}

/** What became of a search in one account. With none of these parts there is nothing yet. */
export interface Found {
  /** When core was asked for what it hasn't answered yet, by the count of the changes. */
  asking?: number;
  /** What it gave last. */
  given?: Given;
  /** Why it didn't answer the last time. What it gave before that stays. */
  trouble?: Trouble;
  /** What the user got from further back since then, one after the other. */
  further?: Given[];
  /** The same as `asking` and `trouble`, of what is still further back. */
  back?: { asking: number } | { trouble: Trouble };
}

/** An answer of core, with what it was asked, and when. */
export type Given = SearchResults & { sent: SearchQuery; asked: number };

/** `until` is when the user can search again, if core said so. */
export type Trouble = { why: "failed" } | { why: "limited"; until?: Date | undefined };

/** The most that core gives. It doesn't say whether there are more. */
const MOST = 50;

type Result = SearchResults["results"][number];
const hasWords = ({ foundBy }: Result) => foundBy.includes("words");
/** Without words core lists what there is from a sender, and has nothing to say of how well each fits. */
const isListed = ({ sent }: Given) => sent.text === undefined;

const answersIn = ({ given, further = [] }: Found): Given[] => (given ? [given, ...further] : []);

/**
 * What a search found, each with when it was asked for. A thread can come again from further back, for its older messages.
 */
export function resultsIn(found: Found): (Result & { asked: number })[] {
  const all = new Map<string, Result & { asked: number }>();
  for (const { results, asked } of answersIn(found)) {
    for (const result of results) {
      if (!all.has(result.thread.id)) {
        all.set(result.thread.id, { ...result, asked });
      }
    }
  }
  return [...all.values()];
}

/** Until when a search looked at all that fits. The user can search what is before that. */
export const backTo = (found: Found): string | undefined => answersIn(found).at(-1)?.completeBackTo;

/** The threads that are only close in meaning, by their IDs, if that sets them apart from others. */
export function nearIn(found: Found): ReadonlySet<string> {
  const results = resultsIn(found);
  const near = results.filter((one) => !hasWords(one));
  return new Set(near.length < results.length ? near.map(({ thread }) => thread.id) : []);
}

/** What to say over the results, of which `here` are still there. */
export function saysFound(found: Found, here: number): string {
  const { given, trouble, further = [] } = found;
  if (!given) {
    return trouble ? "" : "Searching…";
  }
  const results = resultsIn(found);
  if (results.length === 0) {
    return "No email matches this.";
  }
  if (here === 0) {
    return "There’s nothing here any more.";
  }
  if (!isListed(given) && !results.some(hasWords)) {
    return `Nothing has these words. ${here === 1 ? "This is" : "These are"} the closest in meaning.`;
  }
  if (here === 1) {
    return "1 conversation";
  }
  if (isListed(given)) {
    return `${here} conversations, the newest first`;
  }
  // Those from further back come after the others, however well they fit.
  if (further.length > 0) {
    return `${here} conversations`;
  }
  return results.length < MOST
    ? `${here} conversations, the best match first`
    : `The best ${here} matches`;
}

/** That there may be more, as core could search only in one of its two ways. */
export const saysOnlyWords = (found: Found): string | undefined =>
  answersIn(found).some((one) => !isListed(one) && !one.searchedByMeaning)
    ? "Only the words were searched just now. Searching again later may find more."
    : undefined;

/** What may be missing, under the results. */
export function saysMissing(found: Found, language?: string, timeZone?: string): string[] {
  const { given } = found;
  const back = backTo(found);
  const day =
    back !== undefined &&
    new Intl.DateTimeFormat(language, {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone,
    }).format(new Date(back));
  return [
    ...(answersIn(found).some(({ incomplete }) => incomplete)
      ? ["Some email that matches may be missing. More filters or a shorter time may help."]
      : []),
    ...(given && day
      ? [
          isListed(given)
            ? `Only mail since ${day} was looked at.`
            : `Before ${day}, only mail with your words was found.`,
        ]
      : []),
  ];
}

/** When the user can search again. Core counts by the hour, so a few seconds on the way must not show. */
export function saysLimited(until: Date | undefined, language?: string, timeZone?: string): string {
  const often = "You’ve searched a lot this hour.";
  if (!until) {
    return `${often} Try again in a while.`;
  }
  const at = new Date(Math.round(until.getTime() / 60_000) * 60_000);
  const time = shortTime(at.toISOString(), at, language, timeZone);
  return `${often} You can search again at ${time}.`;
}
