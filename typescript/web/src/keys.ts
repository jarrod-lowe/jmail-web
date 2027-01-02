import { tinykeys } from "tinykeys";
import { ALL, ARCHIVE, type List, NOW, ROW, SPAM, SWEEP, TRASH } from "./lists";
import { isCovered } from "./parts";

/** What the keys can do on a page with a list, or with an open thread. */
export interface PageDeeds {
  /** To the next card or message, or the one before. */
  step: (way: 1 | -1) => void;
  move: (place: string) => void;
  flag: () => void;
  /** Seen, or unseen. */
  mark: () => void;
  label: () => void;
  choose?: () => void;
  /** Goes to the button that archives the rest of a batch, or presses it. */
  rest?: () => void;
  /** Back to the list. */
  leave?: () => void;
}

export interface Deeds {
  /** Nothing on other pages. */
  page: PageDeeds | null;
  /** The part of Waiting that its tab leads to. */
  waiting: List;
  go: (path: string) => void;
  undo: () => void;
  search: () => void;
  help: () => void;
}

/** A line in the list of shortcuts, and what its keys do. */
interface Shortcut {
  /** Each is a key, or words between them. */
  shows: readonly string[];
  says: string;
  /** By the keys, as tinykeys reads them. `key` is the last that was pressed. */
  does?: Record<string, (deeds: Deeds, key: string) => void>;
}

/** The places that have a number: the first five in the row. */
const numbered = ROW.slice(0, 5);
const [, ...inWaiting] = numbered;
const names = (lists: readonly List[]) => {
  const all = lists.map(({ name }) => name);
  return `${all.slice(0, -1).join(", ")} or ${all.at(-1)}`;
};
const placeOf = (key: string) => numbered[Number(key) - 1];

/** Where G and then a key leads. */
function pathOf(key: string, waiting: List): string | undefined {
  const tabs = new Map([
    ["s", SWEEP],
    ["n", NOW],
    ["w", waiting],
    ["e", ALL],
  ]);
  return (tabs.get(key.toLowerCase()) ?? placeOf(key))?.path;
}

/**
 * Every key of the app. Some keyboards need Shift for a sign or a number, so it doesn't matter there. All that come after
 * G are in one, as tinykeys would go on waiting for the others.
 */
export const SHORTCUTS: readonly Shortcut[] = [
  {
    shows: ["J", "K"],
    says: "Next card or message, and the one before",
    does: { j: ({ page }) => page?.step(1), k: ({ page }) => page?.step(-1) },
  },
  // The browser does this by itself, as the card or the message has the focus.
  { shows: ["Enter"], says: "Open a card, or close a message" },
  {
    shows: ["Esc"],
    says: "Close, stop choosing, or go back to the list",
    does: { Escape: ({ page }) => page?.leave?.() },
  },
  {
    shows: ["1", "2", "3", "4", "5"],
    says: `Move to ${names(numbered)}`,
    does: {
      "[Shift]+([1-5])": ({ page }, key) => {
        const place = placeOf(key);
        if (place) {
          page?.move(place.id);
        }
      },
    },
  },
  { shows: ["A"], says: "Archive", does: { a: ({ page }) => page?.move(ARCHIVE.id) } },
  {
    shows: ["E"],
    says: "In Sweep, go to “Archive these”. Press it again to archive them",
    does: { e: ({ page }) => page?.rest?.() },
  },
  {
    shows: ["#", "!"],
    says: "Move to Trash, or to Spam",
    does: {
      "[Shift]+#": ({ page }) => page?.move(TRASH.id),
      "[Shift]+!": ({ page }) => page?.move(SPAM.id),
    },
  },
  { shows: ["F"], says: "Flag, or take the flag off", does: { f: ({ page }) => page?.flag() } },
  { shows: ["U"], says: "Mark seen or unseen", does: { u: ({ page }) => page?.mark() } },
  { shows: ["L"], says: "Label", does: { l: ({ page }) => page?.label() } },
  { shows: ["X"], says: "Choose", does: { x: ({ page }) => page?.choose?.() } },
  { shows: ["Z"], says: "Undo", does: { z: ({ undo }) => undo() } },
  {
    shows: ["G", "then", "S", "N", "W", "E"],
    says: "Go to Sweep, Now, Waiting or Everything",
    does: {
      "g [Shift]+([snwe2-5])": ({ waiting, go }, key) => {
        const path = pathOf(key, waiting);
        if (path !== undefined) {
          go(path);
        }
      },
    },
  },
  { shows: ["G", "then", "2", "3", "4", "5"], says: `Go to ${names(inWaiting)}` },
  { shows: ["/"], says: "Search all mail", does: { "[Shift]+/": ({ search }) => search() } },
  { shows: ["?"], says: "This list", does: { "[Shift]+?": ({ help }) => help() } },
];

/** Whether a press isn't for these keys: the user types, something lies over the page, or any but J and K is held. */
const ignore = (event: KeyboardEvent) =>
  event.isComposing ||
  (event.repeat && !/^[jk]$/i.test(event.key)) ||
  isCovered() ||
  Boolean(document.activeElement?.closest("input, textarea, select, [contenteditable]"));

/** Listens for the keys until what it returns is called. `deeds` gives what they can do at that moment. */
export function listen(deeds: () => Deeds): () => void {
  const all = SHORTCUTS.flatMap(({ does = {} }) => Object.entries(does))
    // tinykeys does the first that fits, so those after G come before the same keys alone.
    .toSorted(([a], [b]) => Number(b.includes(" ")) - Number(a.includes(" ")))
    .map(
      ([keys, act]) =>
        [
          keys,
          (event: KeyboardEvent) => {
            // The browser still does what it does on Escape, such as leaving the full screen.
            if (event.key !== "Escape") {
              event.preventDefault();
            }
            act(deeds(), event.key);
          },
        ] as const,
    );
  // Before the page's own, as what Escape closes is still open then.
  return tinykeys(window, Object.fromEntries(all), { ignore, capture: true });
}

/** What the user can go through: what has the focus when they are there, and what has to be in sight. */
interface Stop {
  box: Element;
  focus: HTMLElement | null | undefined;
}

/**
 * Puts the focus on the next one or the one before. If it is on none of them, it goes to the first that is in sight under
 * the bands at the top.
 */
export function stepTo(stops: Stop[], way: 1 | -1, block: "nearest" | "start"): void {
  const at = stops.findLastIndex(({ box }) => box.contains(document.activeElement));
  const lid = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const next =
    at < 0
      ? (stops.find(({ box }) => box.getBoundingClientRect().bottom > lid) ?? stops.at(-1))
      : stops[Math.min(Math.max(at + way, 0), stops.length - 1)];
  next?.focus?.focus({ preventScroll: true });
  (block === "start" ? next?.box : next?.focus)?.scrollIntoView({ block });
}
