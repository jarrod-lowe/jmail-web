import { type ThreadAddress, threadAt } from "./address";
import {
  type Account,
  type Body,
  type Core,
  type Message,
  NoAccount,
  NotThere,
  openCore,
  type ReadThread,
} from "./core";
import { type Live, openLive } from "./live";
import { type Browser, type Login, LoginEnded, openLogin } from "./login";
import { createPace } from "./pace";
import { loadSettings } from "./settings";

export interface LoggedIn {
  name: "loggedIn";
  /** Each with its inbox. */
  accounts: Account[];
  /** When this screen began, as the times of the threads depend on it. */
  now: Date;
  refreshing: boolean;
  /** The last refresh didn't work. */
  failed: boolean;
  /** Core tells the page of changes. False only once that has been missing for a while. */
  updating: boolean;
  /** The thread that shows in place of the inbox. */
  thread: OpenThread | undefined;
}

export type OpenThread = ThreadAddress &
  (
    | { state: "loading" | "failed" | "gone" }
    /** `now` is when it came, as the times of its messages depend on it. */
    | { state: "shown"; read: ReadThread; now: Date }
  );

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
  logIn: () => Promise<void>;
  logOut: () => Promise<void>;
}

/** How long the page may hear nothing of changes before it says so. Most breaks are over sooner. */
const PATIENCE = 60_000;
/** Marks a page in the browser's history that has the inbox before it. */
const FROM_INBOX = "from the inbox";
const LOGIN_FAILED = "Logging in didn't work. Try again.";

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

  function put(next: Screen): void {
    screen = next;
    if (next.name === "loggedOut") {
      // The next person here has no use for the address of a thread.
      browser.history.replaceState(null, "", "/");
    }
    // The one place that opens and closes the connection, so that it never outlives the login.
    if (next.name === "loggedIn") {
      jmail?.live.listen(next.accounts.map(({ liveChannel }) => liveChannel));
    } else {
      jmail?.live.listen([]);
      pace.stop();
    }
    for (const listener of listeners) {
      listener();
    }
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
    const show = (change: Partial<LoggedIn>) => {
      if (
        mine.screen === turns.screen &&
        mine[part] === turns[part] &&
        screen.name === "loggedIn"
      ) {
        put({ ...screen, ...change });
      }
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
        const accounts = await jmail.core.startup();
        if (show({ name: "loggedIn", ...fresh(accounts), updating: true, thread: undefined })) {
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
    const { accounts } = screen;
    const { show, fail } = beginPart("inbox");
    if (!quietly) {
      show({ ...fresh(accounts), refreshing: true });
    }
    try {
      show(fresh(await jmail.core.startup()));
    } catch (error) {
      fail(error, { ...fresh(accounts), failed: true });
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
    if (!at) {
      show({ thread: undefined });
      return;
    }
    show({ thread: { ...at, state: "loading" } });
    try {
      const read = await jmail.core.thread(at.account, at.thread);
      show({ thread: { ...at, state: "shown", read, now: new Date() } });
    } catch (error) {
      fail(error, { thread: { ...at, state: error instanceof NotThere ? "gone" : "failed" } });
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
    logIn,
    logOut,
  };
}

/** An inbox that has just come. */
function fresh(accounts: Account[]): Omit<LoggedIn, "name" | "updating" | "thread"> {
  return { accounts, now: new Date(), refreshing: false, failed: false };
}

/** The screen for a login that can't go on, or nothing if trying again may work. */
function refused(error: unknown): Screen | undefined {
  if (error instanceof LoginEnded) {
    return { name: "loggedOut", message: "Your login has ended. Log in again." };
  }
  return error instanceof NoAccount ? { name: "noAccount" } : undefined;
}
