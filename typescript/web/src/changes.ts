import type { ThreadAddress } from "./address";
import type { ModifiedThread, Thread, ThreadChange } from "./core";
import { belongs, type Count, DAY } from "./lists";

/** What can be changed of a thread. The labels are by their IDs, and the flag is one of them. */
export type What = Pick<
  ThreadChange,
  "read" | "place" | "putOn" | "takeOff" | "timer" | "clearTimer"
> & {
  /** With `read`, that this is only for some messages, by their IDs, and whether the thread is unread then. */
  only?: { messages: string[]; unread: boolean };
};

/**
 * Whether a message that came in is read, as core said. `asked` is when it was asked, by the count of `openChanges`.
 * `arrived` is that of the thread when core first gave the message, so it had come in by then.
 */
export interface Mark {
  id: string;
  read: boolean;
  asked: number;
  arrived: number;
}

/** A change to one thread that the user asked for, until core has answered it. Several can go to core together. */
export interface Change {
  at: ThreadAddress;
  what: What;
  /** The thread as it was on the screen. */
  shown: Thread;
  /** Ends when core has answered. A later change to the same thread waits for it. */
  sent?: Promise<unknown>;
  result?: ModifiedThread;
}

/** Some threads as core gave them. `asked` is when they were asked for, by the count of `openChanges`. */
export interface Page {
  threads: Thread[];
  more: boolean;
  asked: number;
}

interface Answer {
  at: ThreadAddress;
  what: What;
  /** The thread before the change, and as core answered. */
  was: Thread;
  thread: Thread;
  when: number;
}

/**
 * The user's changes, and what core answered to them. What core gives of a list may have been asked for before that, so
 * this says what the lists are, from both. Nothing of a list itself is ever changed.
 */
export interface Changes {
  /** Counts on. It puts what is asked for and what is answered in order. */
  tick: () => number;
  /** These go to core together. */
  begin: (together: Change[]) => void;
  /** Core answered them, perhaps each with a thread, or couldn't be asked. */
  end: (together: Change[]) => void;
  /** The change before this that core hasn't answered, to the same thread. */
  before: (at: ThreadAddress) => Change | undefined;
  /** The thread as core last answered. */
  answered: (at: ThreadAddress) => Thread | undefined;
  /** A thread that was asked for at `asked`, with what has become of it since. */
  thread: (at: ThreadAddress, thread: Thread, asked: number) => Thread;
  /** Which messages of a thread are unread, by their IDs. The newest is first. */
  unread: (at: ThreadAddress, came: Mark[]) => Set<string>;
  /** A list with the threads that are in it now. */
  list: (account: string, list: string, page: Page) => { threads: Thread[]; more: boolean };
  /**
   * How many threads the lists have now, from how many core said. That was asked for at `asked`, and has to have been
   * `quietSince` then when it came, as a count doesn't say whether it has a change that was on its way. `threads` came
   * with the counts, so they say how a thread was counted. What the user saw of it may be newer.
   */
  counts: (account: string, given: Count[], page: Page) => Count[];
  /** Whether a thread that `page` doesn't have changed since, so that it isn't sure how the counts had it. */
  guessed: (account: string, page: Page) => boolean;
  /** Whether no change is on its way, or was at any time since `asked`. */
  quietSince: (asked: number) => boolean;
  clear: () => void;
}

export function openChanges(): Changes {
  let count = 0;
  /** The oldest is first in both. */
  let waiting: Change[] = [];
  let answers: Answer[] = [];
  /** All the changes, also those that core refused. */
  let begun: { change: Change; when: number }[] = [];
  /** When core last answered one, or couldn't be asked. */
  let ended = 0;

  /** The answer counts, unless what core gave has a message that came in later. */
  function thread(at: ThreadAddress, given: Thread, asked: number): Thread {
    const answer = answers.findLast(isAt(at));
    const base = answer && answer.when > asked ? newest(given, answer.thread) : given;
    return waiting.filter(isAt(at)).reduce((now, { what }) => changed(now, what), base);
  }

  function unread(at: ThreadAddress, came: Mark[]): Set<string> {
    const [latest] = came;
    const isFor = ({ read, only }: What, was: Thread, mark: Mark) =>
      only
        ? only.messages.includes(mark.id)
        : read === true
          ? mark.arrived <= was.arrived
          : read === false && mark === latest;
    const isUnread = (mark: Mark) => {
      const since = [
        ...answers.filter(({ when }) => when > mark.asked),
        ...waiting.map((one) => ({ ...one, was: one.shown })),
      ];
      const last = since.filter(isAt(at)).findLast(({ what, was }) => isFor(what, was, mark));
      return !(last?.what.read ?? mark.read);
    };
    return new Set(came.filter(isUnread).map(({ id }) => id));
  }

  /** The threads that changed after the page was asked for, or are changing, and aren't on it, as they are now. */
  function others(account: string, { threads, asked }: Page): Thread[] {
    const had = new Set(threads.map(({ id }) => id));
    const first = new Map<string, { at: ThreadAddress; was: Thread }>();
    for (const { at, was } of [
      ...answers.filter(({ when }) => when > asked),
      ...waiting.map((one) => ({ at: one.at, was: one.shown })),
    ]) {
      if (at.account === account && !had.has(at.thread) && !first.has(at.thread)) {
        first.set(at.thread, { at, was });
      }
    }
    return [...first.values()].map(({ at, was }) => thread(at, was, asked));
  }

  /** The threads of a page as they are now, in its order. */
  const here = (account: string, { threads, asked }: Page) =>
    threads.map((one) => thread({ account, thread: one.id }, one, asked));

  /** The first change of each thread since `asked`. */
  function firsts(account: string, asked: number): Change[] {
    const first = new Map<string, Change>();
    for (const { change, when } of begun) {
      if (when > asked && change.at.account === account && !first.has(change.at.thread)) {
        first.set(change.at.thread, change);
      }
    }
    return [...first.values()];
  }

  return {
    tick: () => {
      count += 1;
      return count;
    },
    begin: (together) => {
      waiting = [...waiting, ...together];
      count += 1;
      begun = [...begun, ...together.map((change) => ({ change, when: count }))];
    },
    end: (together) => {
      waiting = waiting.filter((one) => !together.includes(one));
      count += 1;
      ended = count;
      for (const { at, what: asked, shown: was, result } of together) {
        if (result?.thread) {
          // With a problem, core did none of it.
          const what = result.problem === undefined ? asked : {};
          answers = [...answers, { at, what, was, thread: result.thread, when: count }];
        }
      }
    },
    before: (at) => waiting.findLast(isAt(at)),
    answered: (at) => answers.findLast(isAt(at))?.thread,
    thread,
    unread,
    list: (account, list, page) => {
      const came = others(account, page).filter((one) => !isTooOld(one, page));
      return {
        threads: [...here(account, page), ...came]
          .filter((one) => belongs(one, list))
          .toSorted((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt)),
        more: page.more,
      };
    },
    counts: (account, given, { threads, asked }) => {
      const were = firsts(account, asked).map(({ at, shown }) => {
        const was = threads.find(({ id }) => id === at.thread) ?? shown;
        return { was, is: thread(at, newest(was, shown), asked) };
      });
      return given.map((one) => {
        const sum = { ...one };
        for (const { was, is } of were) {
          add(sum, was, -1);
          add(sum, is, 1);
        }
        return { ...sum, total: Math.max(0, sum.total), unread: Math.max(0, sum.unread) };
      });
    },
    guessed: (account, { threads, asked }) =>
      firsts(account, asked).some(({ at }) => !threads.some(({ id }) => id === at.thread)),
    quietSince: (asked) => waiting.length === 0 && ended < asked,
    clear: () => {
      waiting = [];
      answers = [];
      begun = [];
    },
  };
}

/** Finds what is about a thread. */
export function isAt(at: ThreadAddress) {
  return (one: { at: ThreadAddress }) =>
    one.at.thread === at.thread && one.at.account === at.account;
}

/** What to send to core for a change. `known` is the thread as the user knew it, which says what messages they saw. */
export function toSend({ at, what }: Change, known: Thread): ThreadChange {
  const { putOn = [], takeOff = [], ...rest } = what;
  return {
    id: at.thread,
    ...rest,
    ...(putOn.length > 0 && { putOn }),
    ...(takeOff.length > 0 && { takeOff }),
    arrived: known.arrived,
  };
}

/** What takes a change of labels back. It has to have in it only what the change really put on or took off. */
export function opposite({ putOn = [], takeOff = [] }: What): What {
  return { putOn: takeOff, takeOff: putOn };
}

/**
 * What takes a change back, whatever it was. A rule may have marked the thread read as it moved, which only core's answer
 * says. Then its newest message is marked unread. Any move clears the thread's timer, so that is set again.
 */
export function reversed({ what, shown, result }: Change): What {
  const { place, read, timer } = what;
  const isReadNow = shown.unread && result?.thread?.unread === false;
  // Core takes no move to `day` without a timer, also if the thread is there.
  const isOnlyTimer = place === shown.place && timer !== undefined && !shown.timer;
  return {
    ...opposite(what),
    ...(place !== undefined && {
      ...(!isOnlyTimer && { place: shown.place }),
      ...(isReadNow && { read: false }),
    }),
    ...(isOnlyTimer && { clearTimer: true }),
    ...(place !== undefined &&
      shown.timer && { timer: { at: shown.timer.at, values: shown.timer.values } }),
    ...(read !== undefined && { read: !read }),
  };
}

/** Whether a change can be taken back. Core moves a thread to `day` only with a timer, and a rule may have put it there without. */
export const hasWayBack = ({ what: { place }, shown }: Pick<Change, "what" | "shown">): boolean =>
  place === undefined ||
  place === shown.place ||
  shown.place !== DAY.id ||
  shown.timer !== undefined;

/** Whether two timers are for the same moment, or there are none. Core may write a moment in another way. */
export const isSameTime = (one: { at: string } | undefined, other: { at: string } | undefined) =>
  one && other ? Date.parse(one.at) === Date.parse(other.at) : one === other;

/** Whether two timers are also the same for the rules. With its values in another order, one counts as another. */
export const isSameTimer = (one: Thread["timer"], other: Thread["timer"]) =>
  isSameTime(one, other) && JSON.stringify(one?.values) === JSON.stringify(other?.values);

/** Whether core did what was asked. Its rules may have done something else, or nothing. */
export function isAsAsked({ what, result }: Change): boolean {
  const { place, read, putOn = [], takeOff = [], timer, clearTimer } = what;
  const now = result?.thread;
  if (!now || result?.problem !== undefined) {
    return false;
  }
  const has = new Set(now.labels.map(({ id }) => id));
  return (
    (place === undefined || now.place === place) &&
    (read === undefined || now.unread === !read) &&
    (timer === undefined || isSameTime(now.timer, timer)) &&
    (!clearTimer || now.timer === undefined) &&
    putOn.every((id) => has.has(id)) &&
    !takeOff.some((id) => has.has(id))
  );
}

/** Whether core did nothing at all, so that there is nothing to take back. Without an answer nobody knows. */
export function isUnmoved(change: Change): boolean {
  const { what, shown, result } = change;
  return (
    result !== undefined &&
    (result.problem !== undefined ||
      (!isAsAsked(change) && (what.place === undefined || result.thread?.place === shown.place)))
  );
}

function changed(thread: Thread, what: What): Thread {
  const { read, only, place, putOn = [], takeOff = [], timer, clearTimer } = what;
  const { timer: had, ...rest } = thread;
  const isMoved = place !== undefined && place !== thread.place;
  const isCleared = clearTimer || isMoved;
  const now = timer ? { at: timer.at, by: "you", values: timer.values ?? {} } : !isCleared && had;
  const kept = thread.labels.filter(
    // That of the place before says how it came there, which would be wrong of the new one.
    ({ id }) => !takeOff.includes(id) && !(isMoved && id === thread.place),
  );
  const more = putOn.filter((id) => !kept.some((one) => one.id === id));
  return {
    ...rest,
    ...(now && { timer: now }),
    unread: only?.unread ?? (read === undefined ? thread.unread : !read),
    place: place ?? thread.place,
    // Nothing shows when it was put on, and core's answer says it.
    labels: [...kept, ...more.map((id) => ({ id, by: "you", at: thread.lastAt }))],
  };
}

function newest(given: Thread, answer: Thread): Thread {
  return Date.parse(given.lastAt) > Date.parse(answer.lastAt) ? given : answer;
}

/** Counts a thread in, or with -1 out, if the count is of a list that has it. */
function add(count: Count, thread: Thread, step: 1 | -1): void {
  if (belongs(thread, count.list)) {
    count.total += step;
    count.unread += thread.unread ? step : 0;
  }
}

/** Whether a thread is older than all of a page that isn't the whole list. */
function isTooOld({ lastAt }: Thread, { threads, more }: Page): boolean {
  const oldest = threads.at(-1);
  return more && oldest !== undefined && Date.parse(lastAt) < Date.parse(oldest.lastAt);
}
