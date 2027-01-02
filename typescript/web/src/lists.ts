/** The lists that the app shows. Each `id` is core's. The names are the app's own. */
export interface List {
  id: string;
  /** What it is called, and a thread that was opened from it says that it goes back to. */
  name: string;
  /** Its address has only fixed words in it, or for a label its ID. */
  path: string;
  /** The app says how many threads it has. The others only grow. */
  counted?: true;
  /** The name of its icon, if that isn't its `id`. */
  icon?: string;
  /** The number on its tab leaves it out, as there is nothing to do with what is in it yet. */
  isLater?: true;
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
export const ARCHIVE: List = { id: "archive", name: "Archive", path: "/everything/archive" };
const TRASH: List = { id: "trash", name: "Trash", path: "/everything/trash" };
const SPAM: List = { id: "spam", name: "Spam", path: "/everything/spam" };
export const NOW: List = { id: "now", name: "Now", path: "/now", counted: true };
const LISTEN: List = { id: "listen", name: "Listen", path: "/waiting/listen", counted: true };
const DESK: List = { id: "desk", name: "Desk", path: "/waiting/desk", counted: true };
const THINK: List = { id: "think", name: "Think", path: "/waiting/think", counted: true };
/** Where threads wait that were put off. Core has each there only with a timer, if a person moves it. */
export const DAY: List = {
  id: "day",
  name: "Coming back",
  path: "/waiting/coming-back",
  counted: true,
  isLater: true,
};
export const UNREAD: List = {
  id: "unread",
  name: "Unread",
  path: "/everything/unread",
  counted: true,
  icon: "mail",
};
/** The flag is a label of core's own. */
export const FLAGGED: List = {
  id: "flagged",
  name: "Flagged",
  path: "/everything/flagged",
  icon: "flag",
};
export const ALL: List = { id: "all", name: "Everything", path: "/everything" };

/**
 * What a search found. It has no button among the parts of Everything, and its address doesn't say what was searched for.
 */
export const SEARCH: List = { id: "search", name: "Search", path: "/everything/search" };

export const WAITING: Tab = { name: "Waiting", lists: [LISTEN, DESK, THINK, DAY] };
export const EVERYTHING: Tab = {
  name: "Everything",
  lists: [ALL, UNREAD, FLAGGED, ARCHIVE, TRASH, SPAM],
};
export const TABS: readonly Tab[] = [
  { name: "Sweep", lists: [SWEEP] },
  { name: "Now", lists: [NOW] },
  WAITING,
  EVERYTHING,
];

/**
 * Where the row of a "Move" button can send a thread, in its order. Nothing is sent back to Sweep. The button for a day
 * says what the user chooses next.
 */
export const ROW: readonly List[] = [NOW, LISTEN, DESK, THINK, { ...DAY, name: "A day" }, ARCHIVE];

/** Where only the quiet buttons of an open thread can send it. */
export const QUIET: readonly List[] = [TRASH, SPAM];

const LISTS = [...TABS.flatMap(({ lists }) => lists), SEARCH];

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
  return LISTS.find((list) => list.path === path) ?? labelListAt(path);
}

/** Whether an ID is that of a label that a person made. */
export const isOwnLabel = (id: string) => id.startsWith("lb_");
/** Whether a list has the threads with one label that a person made. */
export const isLabelList = ({ id }: List) => isOwnLabel(id);

export const labelPath = (id: string) => `/everything/label/${id}`;

/** The label's own name can change, so it isn't in here. */
function labelListAt(path: unknown): List | undefined {
  const [, id] = /^\/everything\/label\/(lb_[a-z0-9]+)$/.exec(String(path)) ?? [];
  return id === undefined ? undefined : { id, name: "Label", path: labelPath(id) };
}

/** The tab that a list is in. */
export function tabOf(list: List): Tab | undefined {
  return isLabelList(list) || list === SEARCH
    ? EVERYTHING
    : TABS.find(({ lists }) => lists.includes(list));
}

/** What the app calls a place. Core may have places that the app doesn't know. */
export function placeName(place: string): string | undefined {
  return LISTS.find(({ id }) => id === place && !isWorkedOut(id))?.name;
}

/** These aren't places, so a thread can be in them as well. Trash and spam are left out of them all. */
const isWorkedOut = (id: string) =>
  [ALL, UNREAD, FLAGGED, SEARCH].some((list) => list.id === id) || isOwnLabel(id);

/** Whether core would have a thread in a list. */
export function belongs(
  { place, unread, labels }: { place: string; unread: boolean; labels: { id: string }[] },
  list: string,
): boolean {
  if (!isWorkedOut(list)) {
    return place === list;
  }
  if (place === TRASH.id || place === SPAM.id) {
    return false;
  }
  return list === ALL.id || (list === UNREAD.id ? unread : labels.some(({ id }) => id === list));
}

/** Whether a thread in `place` may be among what a search found. Core looks in Trash and Spam only if it is asked to. */
export const mayBeFound = (place: string, asked: string[]): boolean =>
  (place !== TRASH.id && place !== SPAM.id) || asked.includes(place);
