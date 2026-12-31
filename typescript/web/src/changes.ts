import { type ThreadAddress, threadPath } from "./address";
import type { ModifiedThread, Thread, ThreadChange } from "./core";
import { belongs, SWEEP } from "./lists";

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
  /** How many are unread in Sweep, from how many core said, which came with this page of it. */
  unread: (account: string, count: number, page: Page) => number;
  clear: () => void;
}

export function openChanges(): Changes {
  let count = 0;
  /** The oldest is first in both. */
  let waiting: Change[] = [];
  let answers: Answer[] = [];

  /** The answer counts, unless what core gave has a message that came in later. */
  function thread(at: ThreadAddress, given: Thread, asked: number): Thread {
    const answer = answers.findLast(isAt(at));
    const base = answer && answer.when > asked ? newest(given, answer.thread) : given;
    return waiting.filter(isAt(at)).reduce((now, { what }) => changed(now, what), base);
  }

  /** The threads that changed after the page was asked for, or are changing, and aren't on it. */
  function others(account: string, { threads, asked }: Page): { was: Thread; now: Thread }[] {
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
    return [...first.values()].map(({ at, was }) => ({ was, now: thread(at, was, asked) }));
  }

  return {
    tick: () => {
      count += 1;
      return count;
    },
    begin: (change) => {
      waiting = [...waiting, change];
    },
    end: (change) => {
      waiting = waiting.filter((one) => one !== change);
      const now = change.result?.thread;
      if (now) {
        count += 1;
        answers = [...answers, { at: change.at, was: change.shown, thread: now, when: count }];
      }
    },
    before: (at) => waiting.findLast(isAt(at)),
    answered: (at) => answers.findLast(isAt(at))?.thread,
    thread,
    list: (account, list, page) => {
      const here = page.threads.map((one) => thread({ account, thread: one.id }, one, page.asked));
      const came = others(account, page)
        .map(({ now }) => now)
        .filter((one) => !isTooOld(one, page));
      return {
        threads: [...here, ...came]
          .filter((one) => belongs(one, list))
          .toSorted((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt)),
        more: page.more,
      };
    },
    unread: (account, given, page) => {
      let unread = given;
      for (const one of page.threads) {
        const now = thread({ account, thread: one.id }, one, page.asked);
        unread += counts(now) - counts(one);
      }
      for (const { was, now } of others(account, page)) {
        // Core counted it only if it is one of those that it left off the page.
        unread += counts(now) - (isTooOld(was, page, true) ? counts(was) : 0);
      }
      return Math.max(0, unread);
    },
    clear: () => {
      waiting = [];
      answers = [];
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

const counts = ({ place, unread }: Thread) => Number(place === SWEEP.id && unread);

/** Whether a thread is older than all of a page that isn't the whole list, or with `orAsOld`, as old as its oldest. */
function isTooOld({ lastAt }: Thread, { threads, more }: Page, orAsOld = false): boolean {
  const oldest = threads.at(-1);
  const age = oldest ? Date.parse(oldest.lastAt) - Date.parse(lastAt) : 0;
  return more && oldest !== undefined && (age > 0 || (orAsOld && age === 0));
}
