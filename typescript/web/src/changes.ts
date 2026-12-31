import { type ThreadAddress, threadPath } from "./address";
import type { ModifiedThread, Thread, ThreadChange } from "./core";
import { belongs, type Count } from "./lists";

/** What can be changed of a thread. */
export type What = { read: boolean } | { place: string };

/** A change that the user asked for, until core has answered it. */
export interface Change {
  at: ThreadAddress;
  what: What;
  /** The thread as it was on the screen. */
  shown: Thread;
  /** Core's answer. A later change to the same thread may wait for it. */
  sent?: Promise<ModifiedThread>;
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
  begin: (change: Change) => void;
  /** Core answered, perhaps with a thread, or couldn't be asked. */
  end: (change: Change) => void;
  /** The change before this that core hasn't answered, to the same thread. */
  before: (at: ThreadAddress) => Change | undefined;
  /** The thread as core last answered. */
  answered: (at: ThreadAddress) => Thread | undefined;
  /** A thread that was asked for at `asked`, with what has become of it since. */
  thread: (at: ThreadAddress, thread: Thread, asked: number) => Thread;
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
    begin: (change) => {
      waiting = [...waiting, change];
      count += 1;
      begun = [...begun, { change, when: count }];
    },
    end: (change) => {
      waiting = waiting.filter((one) => one !== change);
      count += 1;
      ended = count;
      const now = change.result?.thread;
      if (now) {
        answers = [...answers, { at: change.at, was: change.shown, thread: now, when: count }];
      }
    },
    before: (at) => waiting.findLast(isAt(at)),
    answered: (at) => answers.findLast(isAt(at))?.thread,
    thread,
    list: (account, list, page) => {
      const here = page.threads.map((one) => thread({ account, thread: one.id }, one, page.asked));
      const came = others(account, page).filter((one) => !isTooOld(one, page));
      return {
        threads: [...here, ...came]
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
function isAt(at: ThreadAddress) {
  const path = threadPath(at);
  return (one: { at: ThreadAddress }) => threadPath(one.at) === path;
}

/** What to send to core for a change. `known` is the thread as the user knew it, which says what messages they saw. */
export function toSend({ at, what }: Change, known: Thread): ThreadChange {
  return { id: at.thread, ...what, arrived: known.arrived };
}

function changed(thread: Thread, what: What): Thread {
  return "read" in what ? { ...thread, unread: !what.read } : { ...thread, place: what.place };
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
