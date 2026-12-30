import { type ThreadAddress, threadAt, threadPath } from "./address";
import {
  type Account,
  type Body,
  type Core,
  type Message,
  NoAccount,
  NotThere,
  openCore,
  type ReadThread,
  type Thread,
  type ThreadChange,
} from "./core";
import { type Live, openLive } from "./live";
import { type Browser, type Login, LoginEnded, openLogin } from "./login";
import { createPace } from "./pace";
import { loadSettings } from "./settings";

export interface LoggedIn {
  name: "loggedIn";
  /** Each with its inbox, as core last gave it. */
  given: Account[];
  /** The same as the user sees it, with the changes that core hasn't answered yet. */
  accounts: Account[];
  /** When this screen began, as the times of the threads depend on it. */
  now: Date;
  refreshing: boolean;
  /** The last refresh didn't work. */
  failed: boolean;
  /** Core tells the page of changes. False only once that has been missing for a while. */
  updating: boolean;
  /** Says what the user asked for that didn't happen. */
  problem: string | undefined;
  /** The thread that shows in place of the inbox. */
  thread: OpenThread | undefined;
}

export type OpenThread = ThreadAddress &
  (
    | { state: "loading" | "failed" | "gone" }
    /** `now` is when it came, as the times of its messages depend on it. */
    | { state: "shown"; read: ReadThread; now: Date }
  );
type ShownThread = Extract<OpenThread, { state: "shown" }>;

/** What the page shows. */
export type Screen =
  | { name: "loading" }
  | { name: "loggedOut"; message?: string }
  | LoggedIn
  | { name: "unreachable"; canLogOut: boolean }
  | { name: "noAccount" };

export interface Session {
  screen: () => Screen;
  /** Calls back at each new screen. What it returns stops that. */
  subscribe: (listener: () => void) => () => void;
  /** Finds out what to show. Also for trying again. */
  open: () => Promise<void>;
  /** Gets the inbox again, with the one there is still showing. */
  refresh: () => Promise<void>;
  /** Goes to a page of the app. */
  go: (path: string) => void;
  /** Goes to the inbox: back to it, if the user came from there. */
  goToInbox: () => void;
  /** Gets the thread that is open again. */
  again: () => Promise<void>;
  /** Gets what a message of an account says. */
  body: (account: string, message: Message) => Promise<Body>;
  /** The user chose to see a suspect message of the open thread. */
  trust: (message: Message) => void;
  /** Marks the open thread unread, and leaves it. */
  markUnread: () => Promise<void>;
  logIn: () => Promise<void>;
  logOut: () => Promise<void>;
}

/** How long the page may hear nothing of changes before it says so. Most breaks are over sooner. */
const PATIENCE = 60_000;
/** Marks a page in the browser's history that has the inbox before it. */
const FROM_INBOX = "from the inbox";
const LOGIN_FAILED = "Logging in didn't work. Try again.";

/** What can be changed of a thread. */
type Change = Omit<ThreadChange, "id" | "seen">;

/** Tells core which messages the user knew of, from the thread as it is on the screen. */
const seen = ({ lastAt }: Thread): Pick<ThreadChange, "seen"> => ({ seen: lastAt });

/** Decides which screen to show, from the login and what core says. */
export function createSession(page: Document, browser: Browser): Session {
  const listeners = new Set<() => void>();
  let screen: Screen = { name: "loading" };
  let jmail: { login: Login; core: Core; live: Live } | undefined;
  let listening = false;
  let patience: ReturnType<typeof setTimeout> | undefined;
  const visible = () => page.visibilityState === "visible";
  /** What the page fetches by itself. */
  const pace = createPace(
    () => fetchInbox(true),
    () => visible() && screen.name === "loggedIn",
  );
  /** Counts what began, for the whole screen and for each part of the mail. */
  const turns = { screen: 0, inbox: 0, thread: 0 };
  /** The changes that core hasn't answered, the oldest first. */
  let waiting: { path: string; change: Change; sent: Promise<unknown> }[] = [];
  /** What core last answered for each thread that was changed, by its path. The answers are numbered. */
  const answers = new Map<string, { thread: Thread; nth: number }>();
  let answered = 0;
  /** The open thread, until it is marked read. It is held back while its newest message hides behind a warning. */
  let unmarked: { thread: ShownThread; held: boolean } | undefined;

  function put(next: Screen): void {
    screen =
      next.name === "loggedIn"
        ? { ...next, accounts: eachThread(next.given, (path, thread) => asAsked(path, thread)) }
        : next;
    if (next.name === "loggedOut") {
      answers.clear();
      // The next person here has no use for the address of a thread.
      browser.history.replaceState(null, "", "/");
    }
    // The one place that opens and closes the connection, so that it never outlives the login.
    if (next.name === "loggedIn") {
      jmail?.live.listen(next.given.map(({ liveChannel }) => liveChannel));
    } else {
      jmail?.live.listen([]);
      pace.stop();
    }
    for (const listener of listeners) {
      listener();
    }
  }

  /** A thread with what the user has asked for since. */
  function asAsked(path: string, thread: Thread): Thread {
    return waiting
      .filter((one) => one.path === path)
      .reduce((now, { change }) => ({ ...now, unread: !change.read }), thread);
  }

  /**
   * A thread that core gave, corrected by an answer that came after it was asked for, as it may be from before that
   * change. `since` is how many answers there were then. If it has a newer message than the answer, it is newer.
   */
  function corrected(path: string, thread: Thread, since: number): Thread {
    const answer = answers.get(path);
    return answer && answer.nth > since ? newest(thread, answer.thread) : thread;
  }

  /** Gets the inbox. An answer that comes on the way counts for more than what it says. */
  async function getInbox(core: Core): Promise<Account[]> {
    const since = answered;
    const accounts = await core.startup();
    return eachThread(accounts, (path, thread) => corrected(path, thread, since));
  }

  /**
   * Begins something that decides the screen. What began earlier can't change it any more, and what this gives
   * says whether it did.
   */
  function begin(): (next: Screen) => boolean {
    turns.screen += 1;
    const mine = turns.screen;
    return (next) => {
      const current = mine === turns.screen;
      if (current) {
        put(next);
      }
      return current;
    };
  }

  /**
   * The same for one part of the mail. The inbox and a thread come without a care for each other, and each changes
   * only what is its own.
   */
  function beginPart(part: "inbox" | "thread") {
    turns[part] += 1;
    const mine = { ...turns };
    const show = (change: Partial<LoggedIn>): boolean => {
      if (
        mine.screen === turns.screen &&
        mine[part] === turns[part] &&
        screen.name === "loggedIn"
      ) {
        put({ ...screen, ...change });
        return true;
      }
      return false;
    };
    const fail = (error: unknown, change: Partial<LoggedIn>) => {
      endIfRefused(error, mine.screen);
      show(change);
    };
    return { show, fail };
  }

  /** Leaves the mail if the login can't go on, and nothing else has begun since `turn`. */
  function endIfRefused(error: unknown, turn: number): void {
    const next = refused(error);
    if (next && turn === turns.screen) {
      begin()(next);
    }
  }

  async function connect(): Promise<NonNullable<typeof jmail>> {
    const settings = await loadSettings(page, browser.fetch);
    const login = openLogin(settings.login, browser, () => void open());
    const core = openCore(settings.api, login.token, browser.fetch);
    const live = openLive(settings.live, login.token, browser.WebSocket, {
      changed: pace.changed,
      listening: (all) => {
        listening = all;
        waitForUpdates();
      },
      ended: (error) => endIfRefused(error, turns.screen),
    });
    return { login, core, live };
  }

  async function open(): Promise<void> {
    const show = begin();
    show({ name: "loading" });
    try {
      jmail ??= await connect();
      const arrival = await jmail.login.finish();
      if (arrival === "leaving") {
        return;
      }
      if (jmail.login.loggedIn()) {
        const given = await getInbox(jmail.core);
        const mail = {
          given,
          accounts: given,
          updating: true,
          problem: undefined,
          thread: undefined,
        };
        if (show({ name: "loggedIn", ...fresh(), ...mail })) {
          await arrive();
        }
      } else if (arrival === "none") {
        show({ name: "loggedOut" });
      } else {
        const message = arrival === "cancelled" ? "You didn't finish logging in." : LOGIN_FAILED;
        show({ name: "loggedOut", message });
      }
    } catch (error) {
      show(refused(error) ?? { name: "unreachable", canLogOut: jmail !== undefined });
    }
  }

  /** For the button. */
  async function refresh(): Promise<void> {
    if (screen.name === "loggedIn" && !screen.refreshing) {
      await pace.now(() => fetchInbox(false));
    }
  }

  /** The page says that it is refreshing, unless nobody asked for it. */
  async function fetchInbox(quietly: boolean): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail) {
      return;
    }
    const { show, fail } = beginPart("inbox");
    if (!quietly) {
      show({ ...fresh(), refreshing: true, problem: undefined });
    }
    try {
      show({ ...fresh(), given: await getInbox(jmail.core) });
    } catch (error) {
      fail(error, { ...fresh(), failed: true });
    }
  }

  /** Says so if the page doesn't hear of changes, but only after a while. */
  function waitForUpdates(): void {
    clearTimeout(patience);
    if (listening) {
      sayUpdating(true);
    } else {
      patience = setTimeout(() => {
        // Coming back begins another wait.
        if (visible() && !listening) {
          sayUpdating(false);
        }
      }, PATIENCE);
    }
  }

  function sayUpdating(updating: boolean): void {
    if (screen.name === "loggedIn" && screen.updating !== updating) {
      put({ ...screen, updating });
    }
  }

  /** Somebody looks at the page again. */
  function look(): void {
    jmail?.live.hurry();
    pace.look();
  }

  /** Shows the page that the address is for, once somebody is logged in. */
  async function arrive(): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail) {
      return;
    }
    const at = threadAt(browser.location.pathname);
    const { show, fail } = beginPart("thread");
    unmarked = undefined;
    if (!at) {
      show({ thread: undefined });
      return;
    }
    show({ thread: { ...at, state: "loading" }, problem: undefined });
    const since = answered;
    try {
      const read = await jmail.core.thread(at.account, at.thread);
      const thread: ShownThread = { ...at, state: "shown", read, now: new Date() };
      if (show({ thread })) {
        const path = threadPath(at);
        const message = newestIn(read);
        // Without it, it is older than what core gave, so the user hasn't seen it, nor been warned if it is suspect.
        if (message && asAsked(path, corrected(path, read.thread, since)).unread) {
          unmarked = { thread, held: message.suspect };
          markRead();
        }
      }
    } catch (error) {
      fail(error, { thread: { ...at, state: error instanceof NotThere ? "gone" : "failed" } });
    }
  }

  /**
   * Changes a thread, and shows it at once. Then it shows what core answers, or if that is nothing, the thread as it
   * was. Changes to one thread go to core one after the other. It gives whether core did it.
   */
  async function changeThread(at: ThreadAddress, shown: Thread, what: Change): Promise<boolean> {
    if (!jmail) {
      return false;
    }
    const { core } = jmail;
    const turn = turns.screen;
    const path = threadPath(at);
    const before = waiting.findLast((one) => one.path === path)?.sent;
    const send = () => core.modify(at.account, { id: at.thread, ...what, ...seen(shown) });
    const sent = before ? before.then(send, send) : send();
    const mine = { path, change: what, sent };
    waiting = [...waiting, mine];
    redraw();
    try {
      const { thread, problem } = await sent;
      settle(mine, thread);
      return problem === undefined;
    } catch (error) {
      settle(mine);
      endIfRefused(error, turn);
      return false;
    }
  }

  /** Core has answered a change, or can't be asked. */
  function settle(change: (typeof waiting)[number], thread?: Thread): void {
    waiting = waiting.filter((one) => one !== change);
    if (thread && screen.name !== "loggedOut") {
      answered += 1;
      answers.set(change.path, { thread, nth: answered });
    }
    if (thread && screen.name === "loggedIn") {
      const given = eachThread(screen.given, (path, before) =>
        path === change.path ? newest(before, thread) : before,
      );
      put({ ...screen, given });
    } else {
      redraw();
    }
  }

  function redraw(): void {
    if (screen.name === "loggedIn") {
      put(screen);
    }
  }

  /** Marks the open thread read, if it isn't yet. In a tab that nobody can see, that waits until somebody does. */
  function markRead(): void {
    if (unmarked && !unmarked.held && page.visibilityState === "visible") {
      const { thread } = unmarked;
      unmarked = undefined;
      void changeThread(thread, thread.read.thread, { read: true });
    }
  }

  function trust(message: Message): void {
    if (unmarked && newestIn(unmarked.thread.read) === message) {
      unmarked.held = false;
      markRead();
    }
  }

  async function markUnread(): Promise<void> {
    if (screen.name !== "loggedIn" || screen.thread?.state !== "shown") {
      return;
    }
    const turn = turns.screen;
    const { thread } = screen;
    const done = changeThread(thread, thread.read.thread, { read: false });
    goToInbox();
    if (!(await done) && turn === turns.screen && screen.name === "loggedIn") {
      put({ ...screen, problem: "Couldn’t mark that conversation as unread." });
    }
  }

  function go(path: string): void {
    browser.history.pushState(FROM_INBOX, "", path);
    void arrive();
  }

  function goToInbox(): void {
    if (browser.history.state === FROM_INBOX) {
      browser.history.back();
    } else {
      browser.history.pushState(null, "", "/");
      void arrive();
    }
  }

  async function body(account: string, message: Message): Promise<Body> {
    if (!jmail) {
      throw new LoginEnded();
    }
    const turn = turns.screen;
    try {
      return await jmail.core.body(account, message);
    } catch (error) {
      endIfRefused(error, turn);
      throw error;
    }
  }

  async function logIn(): Promise<void> {
    const show = begin();
    try {
      await jmail?.login.start();
    } catch {
      show({ name: "loggedOut", message: LOGIN_FAILED });
    }
  }

  async function logOut(): Promise<void> {
    const show = begin();
    // First, as this may leave for another page, and Back would return here.
    browser.history.replaceState(null, "", "/");
    show({ name: "loading" });
    try {
      const result = await jmail?.login.logOut();
      show(
        result === "unreached"
          ? {
              name: "loggedOut",
              message:
                "You are logged out on this device. The login service couldn't be reached to end the login there too.",
            }
          : { name: "loggedOut" },
      );
    } catch {
      show({ name: "unreachable", canLogOut: true });
    }
  }

  browser.events.addEventListener("visibilitychange", () => {
    markRead();
    if (visible()) {
      waitForUpdates();
      look();
    }
  });
  // Coming back from another window beside this one, which hid nothing.
  browser.events.addEventListener("focus", look);
  // The network is back. A connection from before it went may be dead without a word.
  browser.events.addEventListener("online", () => jmail?.live.restart());
  browser.events.addEventListener("popstate", () => void arrive());

  return {
    screen: () => screen,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open,
    refresh,
    go,
    goToInbox,
    again: arrive,
    body,
    trust,
    markUnread,
    logIn,
    logOut,
  };
}

/** For an inbox that has just come. */
function fresh(): Pick<LoggedIn, "now" | "refreshing" | "failed"> {
  return { now: new Date(), refreshing: false, failed: false };
}

/** Changes the threads in the inboxes, and how many are unread to match. */
function eachThread(
  accounts: Account[],
  change: (path: string, thread: Thread) => Thread,
): Account[] {
  return accounts.map((account) => {
    const { totals, inbox } = account;
    let { unread } = totals.inbox;
    const threads = inbox.threads.map((before) => {
      const after = change(threadPath({ account: account.id, thread: before.id }), before);
      unread += Number(after.unread) - Number(before.unread);
      return after;
    });
    return {
      ...account,
      totals: { ...totals, inbox: { ...totals.inbox, unread } },
      inbox: { ...inbox, threads },
    };
  });
}

/** Core's answer to a change, unless what it gave of the thread elsewhere has a message that came in later. */
function newest(given: Thread, answer: Thread): Thread {
  return Date.parse(given.lastAt) > Date.parse(answer.lastAt) ? given : answer;
}

/** The message that says whether a thread is read. */
function newestIn({ messages }: ReadThread): Message | undefined {
  return messages.find(({ direction }) => direction === "in");
}

/** The screen for a login that can't go on, or nothing if trying again may work. */
function refused(error: unknown): Screen | undefined {
  if (error instanceof LoginEnded) {
    return { name: "loggedOut", message: "Your login has ended. Log in again." };
  }
  return error instanceof NoAccount ? { name: "noAccount" } : undefined;
}
