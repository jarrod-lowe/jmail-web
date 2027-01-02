import { LONGEST_SEARCH } from "./core";
import { type List, listAt, SEARCH } from "./lists";

/**
 * What the browser's history remembers of a page beside its address. That of a list is nothing, that of a search an ID,
 * that of a thread the path of its list, and that of a rule the path of a thread. An older version of the app may have
 * written it, so each part is checked before it is used.
 */

/** Where the tab keeps what this login searched for. */
const KEY = "jmail.searches";

/**
 * The texts of the searches since the login, each by an ID. The browser shows addresses, and nobody can wipe the entries
 * of its history behind this one. So an entry has only the ID, and the texts are where a log out can wipe them: in
 * the tab's storage, for after a reload, and in memory, as a browser may refuse to store them.
 */
export function textsIn(storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">) {
  const texts = new Map(attempt(() => read(storage().getItem(KEY))) ?? []);
  return {
    /** What the history is to remember of a search. The same text has the same ID. */
    entry(text: string): { search: string } {
      const known = [...texts].find(([, one]) => one === text)?.[0];
      const id = known ?? crypto.randomUUID().slice(0, 8);
      texts.set(id, text);
      attempt(() => storage().setItem(KEY, JSON.stringify(Object.fromEntries(texts))));
      return { search: id };
    },
    /** The text of the search that the history remembers, if this login made it. */
    textOf(state: unknown): string | undefined {
      const { search: id } = fields(state);
      return typeof id === "string" ? texts.get(id) : undefined;
    },
    forget(): void {
      texts.clear();
      attempt(() => storage().removeItem(KEY));
    },
  };
}

function read(kept: string | null): [string, string][] {
  const all: unknown = JSON.parse(kept ?? "{}");
  return Object.entries(fields(all)).filter((one): one is [string, string] => isSearchable(one[1]));
}

/** Does what a browser may refuse, or what may be damaged. Without it, only a reload loses a search. */
function attempt<T>(what: () => T): T | undefined {
  try {
    return what();
  } catch {
    return undefined;
  }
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
