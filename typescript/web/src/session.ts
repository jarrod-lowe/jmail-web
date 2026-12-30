import { type Account, NoAccount, startup } from "./core";
import { type Browser, type Login, LoginEnded, openLogin } from "./login";
import { loadSettings } from "./settings";

interface LoggedIn {
  name: "loggedIn";
  /** Each with its inbox. */
  accounts: Account[];
  /** When this screen began, as the times of the threads depend on it. */
  now: Date;
  refreshing: boolean;
  /** The last refresh didn't work. */
  failed: boolean;
}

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
  logIn: () => Promise<void>;
  logOut: () => Promise<void>;
}

/**
 * How often an inbox that somebody is looking at is asked for again.
 * REMOVE IN WEB 7, when core tells the page of changes. Coming back to the page still asks.
 */
const CHECK_EVERY = 30_000;

const LOGIN_FAILED = "Logging in didn't work. Try again.";

/** Decides which screen to show, from the login and what core says. */
export function createSession(page: Document, browser: Browser): Session {
  const listeners = new Set<() => void>();
  let screen: Screen = { name: "loading" };
  let jmail: { login: Login; accounts: () => Promise<Account[]> } | undefined;
  let turn = 0;
  let checking = false;

  /** Begins something that decides the screen. What began earlier can't change it any more. */
  function begin(): (next: Screen) => void {
    turn += 1;
    const mine = turn;
    return (next) => {
      if (mine === turn) {
        screen = next;
        for (const listener of listeners) {
          listener();
        }
      }
    };
  }

  async function connect(): Promise<NonNullable<typeof jmail>> {
    const settings = await loadSettings(page, browser.fetch);
    const login = openLogin(settings.login, browser, () => void open());
    return { login, accounts: () => startup(settings.api, login.token, browser.fetch) };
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
        show(loggedIn(await jmail.accounts()));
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

  /** The page says that it is refreshing, unless nobody asked for it. */
  async function refresh(quietly = false): Promise<void> {
    if (screen.name !== "loggedIn" || screen.refreshing || !jmail) {
      return;
    }
    const { accounts } = screen;
    const show = begin();
    if (!quietly) {
      show({ ...loggedIn(accounts), refreshing: true });
    }
    try {
      show(loggedIn(await jmail.accounts()));
    } catch (error) {
      show(refused(error) ?? { ...loggedIn(accounts), failed: true });
    }
  }

  /** Looks for new mail by itself, one at a time. */
  async function check(): Promise<void> {
    if (page.visibilityState !== "visible" || checking) {
      return;
    }
    checking = true;
    await refresh(true);
    checking = false;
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

  const checkNow = () => void check();
  browser.events.addEventListener("visibilitychange", checkNow);
  // Coming back from another window beside this one, which hid nothing.
  browser.events.addEventListener("focus", checkNow);
  setInterval(checkNow, CHECK_EVERY);

  return {
    screen: () => screen,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open,
    refresh: () => refresh(),
    logIn,
    logOut,
  };
}

function loggedIn(accounts: Account[]): LoggedIn {
  return { name: "loggedIn", accounts, now: new Date(), refreshing: false, failed: false };
}

/** The screen for a login that can't go on, or nothing if trying again may work. */
function refused(error: unknown): Screen | undefined {
  if (error instanceof LoginEnded) {
    return { name: "loggedOut", message: "Your login has ended. Log in again." };
  }
  return error instanceof NoAccount ? { name: "noAccount" } : undefined;
}
