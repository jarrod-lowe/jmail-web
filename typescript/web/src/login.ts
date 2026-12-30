import * as oauth from "oauth4webapi";

export interface LoginSettings {
  issuer: string;
  /** The address of the login pages, with no path. */
  pages: string;
  clientId: string;
  scopes: string[];
}

/** What the app uses of the browser. Tests pass their own. */
export interface Browser {
  fetch: typeof fetch;
  /** The class, as partysocket makes the connections. */
  WebSocket: new (address: string, protocols: string[]) => EventTarget;
  localStorage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  sessionStorage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** Runs the work once nobody else has the lock of that name, in any tab. */
  locks: { request: <T>(name: string, work: () => Promise<T>) => Promise<T> };
  location: Pick<Location, "href" | "origin" | "pathname" | "assign" | "replace">;
  history: Pick<History, "state" | "replaceState" | "pushState" | "back">;
  events: Pick<Window, "addEventListener">;
}

export interface Login {
  /** Says whether a login is saved on this device. It may have ended at Cognito. */
  loggedIn: () => boolean;
  /** Goes to the login page. */
  start: () => Promise<void>;
  /** Ends a login, if the login page has just sent the browser back here. */
  finish: () => Promise<Arrival>;
  /** Gives an access token, and never the one that core has just refused. */
  token: (refused?: string) => Promise<string>;
  /** Logs out. Always works on this device: "unreached" says that Cognito may not know. */
  logOut: () => Promise<"leaving" | "unreached">;
}

/** "leaving" says that the browser is on its way to another page. */
export type Arrival = "none" | "leaving" | "cancelled" | "failed";

/** The login is over, and is wiped from this device. */
export class LoginEnded extends Error {}

/** The login may be fine, but it couldn't be renewed now. */
export class LoginUnreachable extends Error {}

const SAVED = "jmail.login";
const PENDING = "jmail.pending";
const WAIT = 10_000;
const WAIT_TO_LOG_OUT = 5_000;
const RENEW_BEFORE = 60_000;

/**
 * The browser's side of logging in, with Cognito's own pages. Only the refresh token is ever saved.
 * The library's errors can have tokens in them, so none leaves this file.
 *
 * `onChange` is called when another tab logs in or out.
 */
export function openLogin(settings: LoginSettings, browser: Browser, onChange: () => void): Login {
  const { localStorage: local, sessionStorage: session, location } = browser;
  const callback = `${location.origin}/callback`;
  const server: oauth.AuthorizationServer = {
    issuer: settings.issuer,
    authorization_endpoint: `${settings.pages}/oauth2/authorize`,
    token_endpoint: `${settings.pages}/oauth2/token`,
    revocation_endpoint: `${settings.pages}/oauth2/revoke`,
  };
  const client: oauth.Client = { client_id: settings.clientId, [oauth.clockTolerance]: 300 };
  // A renewal's ID token isn't used. If a wrong clock made the library refuse it, the new refresh
  // token beside it would be lost, and the old one has been used up.
  const renewing: oauth.Client = { ...client, [oauth.clockTolerance]: Number.MAX_SAFE_INTEGER };
  const request = {
    [oauth.customFetch]: browser.fetch,
    signal: () => AbortSignal.timeout(WAIT),
  };

  let access: { value: string; expires: number } | undefined;
  let renewal: Promise<string> | undefined;

  const loggedIn = () => local.getItem(SAVED) !== null;

  /** One tab at a time, as a refresh token works once. */
  function alone<T>(work: () => Promise<T>): Promise<T> {
    return browser.locks.request("jmail.login", work);
  }

  function wipe(): void {
    access = undefined;
    local.removeItem(SAVED);
  }

  function logoutPage(): string {
    const page = new URL(`${settings.pages}/logout`);
    page.searchParams.set("client_id", settings.clientId);
    page.searchParams.set("logout_uri", `${location.origin}/`);
    return page.href;
  }

  async function start(): Promise<void> {
    const pending = {
      verifier: oauth.generateRandomCodeVerifier(),
      state: oauth.generateRandomState(),
      nonce: oauth.generateRandomNonce(),
    };
    const page = new URL(`${settings.pages}/oauth2/authorize`);
    page.search = new URLSearchParams({
      response_type: "code",
      client_id: settings.clientId,
      redirect_uri: callback,
      scope: settings.scopes.join(" "),
      code_challenge: await oauth.calculatePKCECodeChallenge(pending.verifier),
      code_challenge_method: "S256",
      state: pending.state,
      nonce: pending.nonce,
    }).toString();
    session.setItem(PENDING, JSON.stringify(pending));
    location.assign(page.href);
  }

  async function finish(): Promise<Arrival> {
    if (location.pathname !== "/callback") {
      return "none";
    }
    // First, so that a reload can't do it again.
    const here = new URL(location.href);
    const saved = session.getItem(PENDING);
    browser.history.replaceState(null, "", "/");
    session.removeItem(PENDING);
    if (saved === null) {
      return "failed";
    }
    try {
      const pending = readPending(saved);
      const answer = oauth.validateAuthResponse(server, client, here, pending.state);
      const response = await oauth.authorizationCodeGrantRequest(
        server,
        client,
        oauth.None(),
        answer,
        callback,
        pending.verifier,
        request,
      );
      const tokens = await oauth.processAuthorizationCodeResponse(server, client, response, {
        expectedNonce: pending.nonce,
        requireIdToken: true,
      });
      const refresh = tokens.refresh_token;
      if (!refresh) {
        return "failed";
      }
      await alone(async () => {
        // The other tabs may have somebody else's login. They see this as the end of it.
        wipe();
        local.setItem(SAVED, refresh);
      });
    } catch (error) {
      return error instanceof oauth.AuthorizationResponseError && error.error === "access_denied"
        ? "cancelled"
        : "failed";
    }
    // Ends Cognito's own session in this browser. With it, the next person here could add a passkey.
    location.replace(logoutPage());
    return "leaving";
  }

  async function renew(): Promise<string> {
    const saved = local.getItem(SAVED);
    if (saved === null) {
      access = undefined;
      throw new LoginEnded();
    }
    let tokens: oauth.TokenEndpointResponse;
    try {
      const response = await oauth.refreshTokenGrantRequest(
        server,
        client,
        oauth.None(),
        saved,
        request,
      );
      tokens = await oauth.processRefreshTokenResponse(server, renewing, response);
    } catch (error) {
      if (
        error instanceof oauth.ResponseBodyError &&
        error.status === 400 &&
        error.error === "invalid_grant"
      ) {
        wipe();
        throw new LoginEnded();
      }
      throw new LoginUnreachable();
    }
    if (tokens.refresh_token) {
      local.setItem(SAVED, tokens.refresh_token);
    }
    access = {
      value: tokens.access_token,
      expires: Date.now() + (tokens.expires_in ?? 0) * 1000,
    };
    return tokens.access_token;
  }

  async function token(refused?: string): Promise<string> {
    if (!loggedIn()) {
      access = undefined;
      throw new LoginEnded();
    }
    if (access && access.value !== refused && access.expires - Date.now() >= RENEW_BEFORE) {
      return access.value;
    }
    renewal ??= alone(renew).finally(() => {
      renewal = undefined;
    });
    return renewal;
  }

  async function logOut(): Promise<"leaving" | "unreached"> {
    const reached = await alone(async () => {
      const saved = local.getItem(SAVED);
      wipe();
      return saved === null || revoke(saved);
    });
    if (!reached) {
      return "unreached";
    }
    location.assign(logoutPage());
    return "leaving";
  }

  /** Ends the login at Cognito, and says whether Cognito dealt with it. */
  async function revoke(refresh: string): Promise<boolean> {
    try {
      const response = await oauth.revocationRequest(server, client, oauth.None(), refresh, {
        ...request,
        signal: () => AbortSignal.timeout(WAIT_TO_LOG_OUT),
      });
      return response.status < 500;
    } catch {
      return false;
    }
  }

  browser.events.addEventListener("storage", ({ key, oldValue, newValue }) => {
    // With no key, all of the storage was cleared.
    if (key !== SAVED && key !== null) {
      return;
    }
    if (newValue === null) {
      access = undefined;
    } else if (oldValue !== null) {
      return; // Another tab renewed it.
    }
    onChange();
  });
  browser.events.addEventListener("pageshow", ({ persisted }) => {
    // The back button brought back a page that was asleep, and heard nothing of other tabs.
    if (persisted) {
      access = undefined;
      onChange();
    }
  });

  return { loggedIn, start, finish, token, logOut };
}

function readPending(saved: string): { verifier: string; state: string; nonce: string } {
  const pending: unknown = JSON.parse(saved);
  if (
    typeof pending === "object" &&
    pending !== null &&
    "verifier" in pending &&
    typeof pending.verifier === "string" &&
    "state" in pending &&
    typeof pending.state === "string" &&
    "nonce" in pending &&
    typeof pending.nonce === "string"
  ) {
    return { verifier: pending.verifier, state: pending.state, nonce: pending.nonce };
  }
  throw new Error("the login that was started is not right");
}
