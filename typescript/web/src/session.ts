import { NoAccount, userName } from "./core";
import { type Browser, type Login, LoginEnded, openLogin } from "./login";
import { loadSettings } from "./settings";

/** What the page shows. */
export type Screen =
  | { name: "loading" }
  | { name: "loggedOut"; message?: string }
  | { name: "loggedIn"; user: string }
  | { name: "unreachable"; canLogOut: boolean }
  | { name: "noAccount" };

export interface Session {
  screen: () => Screen;
  /** Calls back at each new screen. What it returns stops that. */
  subscribe: (listener: () => void) => () => void;
  /** Finds out what to show. Also for trying again. */
  open: () => Promise<void>;
  logIn: () => Promise<void>;
  logOut: () => Promise<void>;
}

const LOGIN_FAILED = "Logging in didn't work. Try again.";

/** Decides which screen to show, from the login and what core says. */
export function createSession(page: Document, browser: Browser): Session {
  const listeners = new Set<() => void>();
  let screen: Screen = { name: "loading" };
  let jmail: { login: Login; userName: () => Promise<string> } | undefined;
  let turn = 0;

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
    return { login, userName: () => userName(settings.api, login.token, browser.fetch) };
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
        show({ name: "loggedIn", user: await jmail.userName() });
      } else if (arrival === "none") {
        show({ name: "loggedOut" });
      } else {
        const message = arrival === "cancelled" ? "You didn't finish logging in." : LOGIN_FAILED;
        show({ name: "loggedOut", message });
      }
    } catch (error) {
      if (error instanceof LoginEnded) {
        show({ name: "loggedOut", message: "Your login has ended. Log in again." });
      } else if (error instanceof NoAccount) {
        show({ name: "noAccount" });
      } else {
        show({ name: "unreachable", canLogOut: jmail !== undefined });
      }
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

  return {
    screen: () => screen,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open,
    logIn,
    logOut,
  };
}
