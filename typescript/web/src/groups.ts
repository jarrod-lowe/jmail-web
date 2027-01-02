import type { Thread } from "./core";
import { dayOf, longDay, type Zone } from "./days";
import { DAY, type List, NOW } from "./lists";

/** Some threads of a list under a heading. */
export interface Group {
  /** Tells it from the others, also if its heading changes. */
  key: string;
  /** Nothing if there is no other group. */
  heading: string | undefined;
  threads: Thread[];
}

/** What a list has if its threads aren't simply in core's order, with the latest message first. */
interface Order {
  arrange: (threads: Thread[]) => Thread[];
  /** `threads` are sorted. No group is empty. */
  group: (threads: Thread[], now: Date, zone: Zone, language?: string) => Group[];
}

/** The order of a list, if it has one of its own. The app needs all its threads for that, as the first can be on any page. */
export const orderOf = ({ id }: List): Order | undefined => ORDERS.get(id);

/** The soonest day is first, and what has no day is last. */
const byDay: Order = {
  arrange: (threads) => threads.toSorted((a, b) => timeOf(a) - timeOf(b) || 0),
  group: (threads, now, zone, language) => {
    const today = dayOf(now, zone);
    return inGroups(threads, ({ timer }) => {
      if (!timer) {
        return { key: "none", heading: "No day" };
      }
      // Rules run up to an hour after a time has come, so one that has passed counts as today.
      const day = dayOf(timer.at, zone);
      return day <= today
        ? { key: today, heading: "Today" }
        : { key: day, heading: longDay(day, now, zone, language) };
    });
  },
};

/** What came back is first, the last to do so on top. */
const withBack: Order = {
  arrange: (threads) =>
    threads.toSorted((a, b) => (backAt(b) ?? -Infinity) - (backAt(a) ?? -Infinity) || 0),
  group: (threads, now, zone) => {
    const today = dayOf(now, zone);
    const isAnyBack = threads.some((one) => backAt(one) !== undefined);
    return inGroups(threads, (thread) => {
      const at = backAt(thread);
      if (at === undefined) {
        return { key: "rest", heading: isAnyBack ? "The rest" : undefined };
      }
      // The device's clock can be behind core's.
      return dayOf(new Date(at), zone) >= today
        ? { key: "today", heading: "Back today" }
        : { key: "earlier", heading: "Came back earlier" };
    });
  },
};

const ORDERS: ReadonlyMap<string, Order> = new Map([
  [DAY.id, byDay],
  [NOW.id, withBack],
]);

const timeOf = ({ timer }: Thread) => (timer ? Date.parse(timer.at) : Infinity);

/** When a rule moved a thread from where it waited for a day to where it is now, as its time came or something came in. */
function backAt({ place, labels }: Thread): number | undefined {
  const label = labels.find(({ id }) => id === place);
  if (!label?.by || label.by === "you" || label.from !== DAY.id) {
    return undefined;
  }
  const at = Date.parse(label.at);
  return Number.isNaN(at) ? undefined : at;
}

function inGroups(threads: Thread[], groupOf: (thread: Thread) => Omit<Group, "threads">): Group[] {
  const groups = new Map<string, Group>();
  for (const one of threads) {
    const { key, heading } = groupOf(one);
    groups.set(key, { key, heading, threads: [...(groups.get(key)?.threads ?? []), one] });
  }
  return [...groups.values()];
}
