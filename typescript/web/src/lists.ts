/** The lists that the app shows. Each `id` is core's. The names are the app's own. */
export interface List {
  id: string;
  /** What it is called, and a thread that was opened from it says that it goes back to. */
  name: string;
  /** Its address has only these fixed words in it. */
  path: string;
  /** The app says how many threads it has. The others only grow. */
  counted?: true;
}

/** How many threads a list has, by its ID, as core gives it. */
export interface Count {
  list: string;
  total: number;
  unread: number;
}

export interface Tab {
  name: string;
  /** If there are several, the user chooses one inside the tab. */
  lists: readonly [List, ...List[]];
}

/** The owner's name for it. Core calls it `inbox`. */
export const SWEEP: List = { id: "inbox", name: "Sweep", path: "/", counted: true };
const ARCHIVE: List = { id: "archive", name: "Archive", path: "/everything/archive" };
const TRASH: List = { id: "trash", name: "Trash", path: "/everything/trash" };
const SPAM: List = { id: "spam", name: "Spam", path: "/everything/spam" };
const NOW: List = { id: "now", name: "Now", path: "/now", counted: true };
const LISTEN: List = { id: "listen", name: "Listen", path: "/waiting/listen", counted: true };
const DESK: List = { id: "desk", name: "Desk", path: "/waiting/desk", counted: true };
const THINK: List = { id: "think", name: "Think", path: "/waiting/think", counted: true };
const UNREAD: List = {
  id: "unread",
  name: "Unread",
  path: "/everything/unread",
  counted: true,
};
const ALL: List = { id: "all", name: "Everything", path: "/everything" };

export const WAITING: Tab = { name: "Waiting", lists: [LISTEN, DESK, THINK] };
export const EVERYTHING: Tab = {
  name: "Everything",
  lists: [ALL, UNREAD, ARCHIVE, TRASH, SPAM],
};
export const TABS: readonly Tab[] = [
  { name: "Sweep", lists: [SWEEP] },
  { name: "Now", lists: [NOW] },
  WAITING,
  EVERYTHING,
];

/** Where the row of a "Move" button can send a thread, in its order. Nothing is sent back to Sweep. */
export const ROW: readonly List[] = [NOW, LISTEN, DESK, THINK, ARCHIVE];

/** Where only the quiet buttons of an open thread can send it. */
export const QUIET: readonly List[] = [TRASH, SPAM];

const LISTS = TABS.flatMap(({ lists }) => lists);

/** Adds up the counts of these lists. Nothing if there are no threads, or the app doesn't count them. */
export function sumOf(counts: Count[], lists: readonly List[]): Omit<Count, "list"> | undefined {
  const ids = new Set(lists.filter(({ counted }) => counted).map(({ id }) => id));
  const those = counts.filter(({ list }) => ids.has(list));
  const total = those.reduce((sum, one) => sum + one.total, 0);
  return total > 0
    ? { total, unread: those.reduce((sum, one) => sum + unreadOf(one), 0) }
    : undefined;
}

/** That all of Unread is unread goes without saying. */
const unreadOf = ({ list, unread }: Count) => (list === UNREAD.id ? 0 : unread);

/** The list at a path, or nothing if it is any other page. */
export function listAt(path: unknown): List | undefined {
  return LISTS.find((list) => list.path === path);
}

/** What the app calls a place. Core may have places that the app doesn't know. */
export function placeName(place: string): string | undefined {
  return LISTS.find(({ id }) => id === place && !isWorkedOut(id))?.name;
}

/** Core works these two out from the threads, so no thread is in them as a place. */
const isWorkedOut = (id: string) => id === ALL.id || id === UNREAD.id;

/** Whether core would have a thread in a list. */
export function belongs({ place, unread }: { place: string; unread: boolean }, list: string) {
  if (!isWorkedOut(list)) {
    return place === list;
  }
  return place !== "trash" && place !== "spam" && (list === ALL.id || unread);
}
