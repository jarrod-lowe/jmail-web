import { keyOf, readWanted, type Wanted } from "./filters";
import { type List, listAt, SEARCH } from "./lists";

/**
 * What the browser's history remembers of a page beside its address. That of a list is nothing, that of a search an ID,
 * that of a thread the path of its list, and that of a rule the path of a thread. An older version of the app may have
 * written it, so each part is checked before it is used.
 */

/** Where the tab keeps what this login searched for. */
const KEY = "jmail.searches";

/**
 * What was searched for since the login, each by an ID. The browser shows addresses, and nobody can wipe the entries of its
 * history behind this one. So an entry has only the ID, and the words and filters are where a log out can wipe them:
 * in the tab's storage, for after a reload, and in memory, as a browser may refuse to store them.
 */
export function searchesIn(storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">) {
  const searches = new Map(attempt(() => read(storage().getItem(KEY))) ?? []);
  return {
    /** What the history is to remember of a search. The same one has the same ID. */
    entry(wanted: Wanted): { search: string } {
      const key = keyOf(wanted);
      const known = [...searches].find(([, one]) => keyOf(one) === key)?.[0];
      const id = known ?? crypto.randomUUID().slice(0, 8);
      searches.set(id, wanted);
      attempt(() => storage().setItem(KEY, JSON.stringify(Object.fromEntries(searches))));
      return { search: id };
    },
    /** The search that the history remembers, if this login made it. */
    wantedOf(state: unknown): Wanted | undefined {
      const { search: id } = fields(state);
      return typeof id === "string" ? searches.get(id) : undefined;
    },
    forget(): void {
      searches.clear();
      attempt(() => storage().removeItem(KEY));
    },
  };
}

function read(kept: string | null): [string, Wanted][] {
  const all: unknown = JSON.parse(kept ?? "{}");
  return Object.entries(fields(all)).flatMap(([id, value]): [string, Wanted][] => {
    const wanted = readWanted(value);
    return wanted ? [[id, wanted]] : [];
  });
}

/** Does what a browser may refuse, or what may be damaged. Without it, only a reload loses a search. */
function attempt<T>(what: () => T): T | undefined {
  try {
    return what();
  } catch {
    return undefined;
  }
}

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
