import type { Thread } from "./core";
import { foldTogether } from "./folds";

/** How many cards show at a time. The threads of a sender that folds are one. */
const MOST_AT_ONCE = 13;
/** How many core can move in one call, so that the whole batch can go at once. */
const MOST_IN_BATCH = 100;

/** Sweep as it is now. */
export interface Sweep {
  /** Its threads, the newest first. */
  threads: Thread[];
  /** What core gave of it, without the user's changes, and whether there are older ones. */
  given: { threads: Thread[]; more: boolean };
  /** How many there are in all. */
  total: number;
}

/** What to say of the batch that shows. */
export interface BatchNow {
  /** Goes up with each one. */
  nth: number;
  /** Why it is there: it is where the user began, or comes after another, or has those that they left. */
  kind: "first" | "next" | "again";
  /** How many threads it began with. None if there are none in Sweep. */
  size: number;
  /** How many came in since, and aren't in it. */
  added: number;
  /** How many threads the next one has. While older ones are still to come, it is a guess. */
  next: number;
  /** Older threads are needed, now or soon. */
  isShort: boolean;
  /** Nothing can show before they are there. */
  waits: boolean;
}

/** A thread as it was when somebody last saw it here. */
interface Shown {
  id: string;
  lastAt: string;
  arrived: number;
  /** It isn't in Sweep any more. */
  isOut?: boolean;
}

interface Batch {
  kind: BatchNow["kind"];
  size: number;
  /** What came after this is new. */
  since: number;
  shown: Shown[];
}

interface State {
  nth: number;
  /** Nothing if there is nothing in Sweep. */
  batch?: Batch;
  /** Those that the user left for later, the longest left first. */
  left: Shown[];
}
export type Before = ReadonlyMap<string, State>;

/**
 * Sweep a few threads at a time, for each account. A batch has the same threads until the last of them has gone, and then
 * the next one comes by itself. It is all kept only here, so a reload begins again.
 */
export interface Batches {
  /** What shows of Sweep. It goes on to the next batch if it is time, unless `mayTurn` is false. */
  settle: (
    account: string,
    sweep: Sweep,
    mayTurn?: boolean,
  ) => { threads: Thread[]; batch: BatchNow };
  /** Puts what came in since into the batch. */
  showNew: (account: string) => void;
  /** Leaves the threads of the batch for later. */
  leave: (account: string) => void;
  /**
   * Core left a thread in Sweep that the user moved. So it goes back to its spot in the batch, also with something new in
   * it, as they are told why it stayed. If another batch shows by then, it is new there.
   */
  stayed: (account: string, thread: Thread) => void;
  /** What there is now of some accounts, for `back`. */
  now: (accounts: string[]) => Before;
  /** Puts back the batch that there was. If that is the one that shows, it stays as it is. */
  back: (before: Before) => void;
  clear: () => void;
}

export function openBatches(): Batches {
  const states = new Map<string, State>();
  /** Sweep as it last was. */
  const sweeps = new Map<string, Sweep>();
  let count = 0;
  const nextNth = () => {
    count += 1;
    return count;
  };

  function settle(account: string, sweep: Sweep, mayTurn = true) {
    sweeps.set(account, sweep);
    let state = follow(states.get(account) ?? { nth: 0, left: [] }, sweep);
    let next = cut(state, sweep);
    const isOver = !state.batch?.shown.some(({ isOut }) => !isOut);
    if (isOver && mayTurn && (next.threads.length > 0 ? next.isReady : !next.isShort)) {
      const { threads, kind } = next;
      if (threads.length > 0) {
        const ids = new Set(threads.map(({ id }) => id));
        state = {
          nth: nextNth(),
          batch: {
            // After an empty Sweep this is a new beginning.
            kind: state.batch ? kind : "first",
            size: threads.length,
            since: newest([...sweep.threads, ...(state.batch?.shown ?? [])], state.batch?.since),
            shown: threads.map(shown),
          },
          left: state.left.filter(({ id }) => !ids.has(id)),
        };
        next = cut(state, sweep);
      } else if (state.batch) {
        state = { nth: nextNth(), left: [] };
      }
    }
    states.set(account, state);
    const { nth, batch } = state;
    const ids = idsOf(batch?.shown ?? []);
    const threads = sweep.threads.filter(({ id }) => ids.has(id));
    const isMissing = (batch?.shown ?? []).some((one) => !one.isOut && !isIn(one, sweep));
    const now: BatchNow = {
      nth,
      kind: batch?.kind ?? "first",
      size: batch?.size ?? 0,
      added: added(state, sweep).length,
      next: next.size,
      isShort: isMissing || next.isShort,
      waits: threads.length === 0 && (isMissing || next.isShort),
    };
    return { threads, batch: now };
  }

  return {
    settle,
    showNew: (account) => {
      const state = states.get(account);
      const sweep = sweeps.get(account);
      if (!state?.batch || !sweep) {
        return;
      }
      const { batch } = state;
      const has = idsOf(batch.shown);
      const room = MOST_IN_BATCH - sweep.threads.filter(({ id }) => has.has(id)).length;
      const more = added(state, sweep).slice(0, Math.max(0, room));
      states.set(account, {
        ...state,
        batch: {
          ...batch,
          since: newest(sweep.threads, batch.since),
          shown: [...more.map(shown), ...batch.shown],
        },
      });
    },
    leave: (account) => {
      const state = states.get(account);
      if (state?.batch) {
        const { batch, left } = state;
        const going = batch.shown.filter(({ isOut }) => !isOut);
        states.set(account, {
          nth: nextNth(),
          // It is over, so the next one comes as soon as it is there.
          batch: { ...batch, kind: "next", shown: [] },
          left: [...left, ...going],
        });
      }
    },
    stayed: (account, thread) => {
      const state = states.get(account);
      if (state?.batch) {
        const { batch } = state;
        const now = batch.shown.map((one) => (one.id === thread.id ? shown(thread) : one));
        states.set(account, { ...state, batch: { ...batch, shown: now } });
      }
    },
    now: (accounts) =>
      new Map(
        accounts.flatMap((account) => {
          const state = states.get(account);
          return state ? [[account, state] as const] : [];
        }),
      ),
    back: (before) => {
      for (const [account, state] of before) {
        if (states.get(account)?.nth !== state.nth) {
          states.set(account, state);
        }
      }
    },
    clear: () => {
      states.clear();
      sweeps.clear();
    },
  };
}

/** The same batch, after what became of its threads and of those that were left. */
function follow({ nth, batch, left }: State, sweep: Sweep): State {
  const now = new Map(sweep.threads.map((one) => [one.id, one]));
  return {
    nth,
    ...(batch && {
      batch: {
        ...batch,
        shown: batch.shown.flatMap((one) => {
          const thread = now.get(one.id);
          if (!thread) {
            return [isGone(one, sweep) ? { ...one, isOut: true } : one];
          }
          // It left, and came back because of something new.
          return one.isOut && thread.arrived > one.arrived ? [] : [shown(thread)];
        }),
      },
    }),
    // With something new, it isn't one that the user left.
    left: left.filter((one) => {
      const thread = now.get(one.id);
      return thread ? thread.arrived <= one.arrived : !isGone(one, sweep);
    }),
  };
}

/**
 * What the next batch would have: those that are in none yet, or if there are none, those that were left. `size` also
 * counts what is only on older pages. `isShort` is that some of it isn't there yet, and `isReady` that all of it is.
 */
function cut({ batch, left }: State, sweep: Sweep) {
  const { threads, given, total } = sweep;
  const has = idsOf([...(batch?.shown ?? []).filter(({ isOut }) => !isOut), ...left]);
  const fresh = threads.filter(({ id }) => !has.has(id));
  let number = fresh.length;
  if (given.more) {
    // If nothing else is known, core still says that there is something.
    number = Math.max(number, total - has.size, has.size > 0 ? 0 : 1);
  }
  if (number > 0) {
    // Nobody knows yet who wrote those that are still to come, so each counts as a card.
    const older = number - fresh.length;
    const cards = foldTogether(fresh, (one) => one);
    const wanted = sizeOf(cards.length + older);
    const { taken, isFull } = take(cards, wanted);
    const isShort = given.more && !isFull && cards.length < wanted;
    return {
      kind: "next" as const,
      size: taken.length + (isShort ? wanted - cards.length : 0),
      threads: taken,
      isShort,
      isReady: !isShort,
    };
  }
  const now = new Map(threads.map((one) => [one.id, one]));
  const cards = foldTogether(left, ({ id }) => now.get(id));
  const { taken } = take(cards, sizeOf(cards.length));
  const those = taken.flatMap(({ id }) => now.get(id) ?? []);
  const isShort = those.length < taken.length;
  return {
    kind: "again" as const,
    size: taken.length,
    threads: those,
    isShort,
    isReady: !isShort,
  };
}

/** How many of them are in the next batch. They are evened out, so that there is no last one with a single card. */
const sizeOf = (number: number) =>
  number === 0 ? 0 : Math.ceil(number / Math.ceil(number / MOST_AT_ONCE));

/**
 * What is in the first `wanted` cards. One that would make the batch too big for core waits whole, and so do those after
 * it. But if that is the very first, what fits of it comes, as it would never fit.
 */
function take<T>(cards: T[][], wanted: number): { taken: T[]; isFull: boolean } {
  const taken: T[] = [];
  for (const card of cards.slice(0, wanted)) {
    if (taken.length + card.length > MOST_IN_BATCH) {
      return { taken: taken.length > 0 ? taken : card.slice(0, MOST_IN_BATCH), isFull: true };
    }
    taken.push(...card);
  }
  return { taken, isFull: false };
}

/** Those that came in since the batch began. */
function added({ batch, left }: State, { threads }: Sweep): Thread[] {
  if (!batch) {
    return [];
  }
  const has = idsOf([...batch.shown, ...left]);
  return threads.filter(({ id, lastAt }) => !has.has(id) && Date.parse(lastAt) > batch.since);
}

/** Whether a thread is surely not in Sweep, and not only further down than what core gave. */
function isGone(one: Shown, sweep: Sweep): boolean {
  const { threads, more } = sweep.given;
  const oldest = threads.at(-1);
  return (
    !isIn(one, sweep) &&
    (!more ||
      threads.some(({ id }) => id === one.id) ||
      (oldest !== undefined && Date.parse(one.lastAt) > Date.parse(oldest.lastAt)))
  );
}

const isIn = ({ id }: Shown, { threads }: Sweep) => threads.some((one) => one.id === id);
const idsOf = (all: { id: string }[]) => new Set(all.map(({ id }) => id));
const shown = ({ id, lastAt, arrived }: Thread): Shown => ({ id, lastAt, arrived });
const newest = (all: { lastAt: string }[], since = 0) =>
  Math.max(since, ...all.map(({ lastAt }) => Date.parse(lastAt)));
