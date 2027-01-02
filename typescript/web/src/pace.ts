/** Decides when to fetch: one at a time, and not too often. */
export interface Pace {
  /** Something changed. One that is under way may have missed it, so there is one more after that. */
  changed: () => void;
  /** Somebody looks at the page again. One that is under way will do. */
  look: () => void;
  /** Fetches at once, in place of one that is under way. */
  now: (fetch: () => Promise<void>) => Promise<void>;
  /** Forgets what is wanted and what is under way. */
  stop: () => void;
}

/** The least time from the start of one to the start of the next, for each call that one takes. */
const EVERY = 2_000;

/**
 * `visible` says whether somebody can see what comes. Until then nothing is fetched, but it isn't forgotten. `calls` is how
 * many calls to core one takes, one after the other.
 */
export function createPace(
  fetch: () => Promise<void>,
  visible: () => boolean,
  calls: () => number = () => 1,
): Pace {
  let wanted = false;
  let busy = false;
  let turn = 0;
  let began = -EVERY;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function next(): void {
    clearTimeout(timer);
    if (!wanted || busy || !visible()) {
      return;
    }
    const wait = began + EVERY * calls() - performance.now();
    if (wait > 0) {
      timer = setTimeout(next, wait);
    } else {
      void now(fetch);
    }
  }

  async function now(work: () => Promise<void>): Promise<void> {
    clearTimeout(timer);
    wanted = false;
    busy = true;
    began = performance.now();
    turn += 1;
    const mine = turn;
    await work();
    if (mine === turn) {
      busy = false;
      next();
    }
  }

  return {
    changed: () => {
      wanted = true;
      next();
    },
    look: () => {
      wanted ||= !busy;
      next();
    },
    now,
    stop: () => {
      clearTimeout(timer);
      wanted = false;
      busy = false;
      turn += 1;
    },
  };
}
