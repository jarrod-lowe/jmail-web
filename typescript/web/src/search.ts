import type { SearchResults } from "./core";
import { shortTime } from "./dates";

/** A search that the user asked for, as core answered it. Only they can ask again, as each one costs. */
export interface Search {
  text: string;
  /** Each has another. Asking again with the same text leaves it. */
  nth: number;
  /** By the account. */
  found: Record<string, Found>;
}

/** What became of a search in one account. With none of these parts there is nothing yet. */
export interface Found {
  /** When core was asked for what it hasn't answered yet, by the count of the changes. */
  asking?: number;
  /** What it gave last, and when it was asked for that. */
  given?: SearchResults & { asked: number };
  /** Why it didn't answer the last time. What it gave before that stays. */
  trouble?: Trouble;
}

/** `until` is when the user can search again, if core said so. */
export type Trouble = { why: "failed" } | { why: "limited"; until?: Date | undefined };

/** The most that core gives. It doesn't say whether there are more. */
const MOST = 50;

type Result = SearchResults["results"][number];
const hasWords = ({ foundBy }: Result) => foundBy.includes("words");

/** The threads that are only close in meaning, by their IDs, if that sets them apart from others. */
export function nearIn({ given }: Found): ReadonlySet<string> {
  const results = given?.results ?? [];
  const near = results.filter((one) => !hasWords(one));
  return new Set(near.length < results.length ? near.map(({ thread }) => thread.id) : []);
}

/** What to say over the results, of which `here` are still there. */
export function saysFound({ given, trouble }: Found, here: number): string {
  if (!given) {
    return trouble ? "" : "Searching…";
  }
  const { results } = given;
  if (results.length === 0) {
    return "No email matches this.";
  }
  if (here === 0) {
    return "There’s nothing here any more.";
  }
  if (!results.some(hasWords)) {
    return `Nothing has these words. ${here === 1 ? "This is" : "These are"} the closest in meaning.`;
  }
  if (here === 1) {
    return "1 conversation";
  }
  return results.length < MOST
    ? `${here} conversations, the best match first`
    : `The best ${here} matches`;
}

/** That there may be more, as core could search only in one of its two ways. */
export const saysOnlyWords = ({ given }: Found): string | undefined =>
  given?.searchedByMeaning === false
    ? "Only the words were searched just now. Searching again later may find more."
    : undefined;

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
