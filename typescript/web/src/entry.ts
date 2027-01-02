import { LONGEST_SEARCH } from "./core";
import { type List, listAt, SEARCH } from "./lists";

/**
 * What the browser's history remembers of a page beside its address. That of a list is nothing, that of a thread the path
 * of its list, and that of a rule the path of a thread. An older version of the app may have written it, so each part is
 * checked before it is used.
 */

/**
 * That of a search. The browser shows addresses, so the text is only here. `mark` is of this login in this tab, as nobody
 * can wipe the entries behind this one at a log out.
 */
export const searchEntry = (text: string, mark: string) => ({ search: text, mark });

/** The text of a search, if this login made it. */
export function searchIn(state: unknown, mark: string | null): string | undefined {
  const { search, mark: of } = fields(state);
  const isOurs = mark !== null && of === mark;
  return isOurs && isSearchable(search) ? search : undefined;
}

/** Whether core would take a text to search for. */
export const isSearchable = (text: unknown): text is string =>
  typeof text === "string" && text.trim() !== "" && text.length <= LONGEST_SEARCH;

/** That of a thread that was opened from a list, perhaps to show one message first. */
export const threadEntry = (list: List, message?: string) =>
  message === undefined ? list.path : { list: list.path, message };

/** The list that a thread was opened from, and the message that a search found in it. */
export function threadFrom(state: unknown): { list?: List; message?: string } {
  const { list: path, message } = typeof state === "string" ? { list: state } : fields(state);
  const list = listAt(path);
  return {
    ...(list && { list }),
    ...(list === SEARCH && isId(message) && { message }),
  };
}

const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9]+$/.test(value);

function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}
