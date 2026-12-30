import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { device, LOGIN, ORIGIN, PAGES, SAVED, services, type Tab } from "./fakes";
import { type Browser, type Login, LoginEnded, LoginUnreachable, openLogin } from "./login";

const LOGOUT = `${PAGES}/logout?client_id=madeup&logout_uri=${encodeURIComponent(`${ORIGIN}/`)}`;

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-01T00:00:00Z"), toFake: ["Date"] });
  world = services();
  phone = device(world.fetch, world.live.Socket);
});

afterEach(() => {
  vi.useRealTimers();
});

function open(tab: Browser): { login: Login; changed: ReturnType<typeof vi.fn<() => void>> } {
  const changed = vi.fn<() => void>();
  return { login: openLogin(LOGIN, tab, changed), changed };
}

/** Opens a tab on a device where somebody is logged in. */
function loggedInTab() {
  const tab = phone.openTab();
  if (phone.saved() === null) {
    tab.localStorage.setItem(SAVED, world.give());
  }
  return { tab, ...open(tab) };
}

/** Presses "Log in", and gives what the login page was asked. */
async function begin(tab: Tab, login: Login): Promise<URLSearchParams> {
  await login.start();
  const asked = new URL(tab.went.at(-1) ?? "").searchParams;
  world.nonce = asked.get("nonce") ?? "";
  return asked;
}

function comeBack(tab: Tab, answer: Record<string, string>): void {
  tab.goTo(`${ORIGIN}/callback?${new URLSearchParams(answer).toString()}`);
}

test("start goes to the login page, with PKCE, a state and a nonce", async () => {
  const tab = phone.openTab();
  const asked = await begin(tab, open(tab).login);
  expect(tab.went[0]?.split("?")[0]).toBe(`${PAGES}/oauth2/authorize`);
  expect(Object.fromEntries(asked)).toMatchObject({
    response_type: "code",
    client_id: "madeup",
    redirect_uri: `${ORIGIN}/callback`,
    scope: "openid jmail-core/api",
    code_challenge_method: "S256",
  });
  expect(asked.get("code_challenge")).toMatch(/^[\w-]{43}$/);
  expect(asked.get("state")).toMatch(/^[\w-]{43}$/);
  expect(asked.get("nonce")).toMatch(/^[\w-]{43}$/);
  expect(phone.saved()).toBeNull();
});

test("finish saves only the refresh token, and ends the session of the login page", async () => {
  const tab = phone.openTab();
  const { login } = open(tab);
  const asked = await begin(tab, login);
  comeBack(tab, { code: "abc", state: asked.get("state") ?? "" });

  expect(await login.finish()).toBe("leaving");
  const form = world.calls[0]?.form;
  expect(form?.get("grant_type")).toBe("authorization_code");
  expect(form?.get("code")).toBe("abc");
  expect(form?.get("client_id")).toBe("madeup");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(form?.get("code_verifier") ?? ""),
  );
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  expect(challenge).toBe(asked.get("code_challenge"));
  expect(phone.all()).toBe(JSON.stringify([[SAVED, "refresh-1"]]));
  expect(tab.sessionStorage.all()).toBe("[]");
  expect(tab.location.href).toBe(`${ORIGIN}/`);
  expect(tab.went.at(-1)).toBe(LOGOUT);
});

test("the address and the pending login are gone before Cognito is asked", async () => {
  const tab = phone.openTab();
  const { login } = open(tab);
  const asked = await begin(tab, login);
  comeBack(tab, { code: "abc", state: asked.get("state") ?? "" });
  let seen = "";
  world.next.set("/oauth2/token", () => {
    seen = tab.location.href + tab.sessionStorage.all();
    throw new TypeError("no network");
  });
  expect(await login.finish()).toBe("failed");
  expect(seen).toBe(`${ORIGIN}/[]`);
  // A reload is at the start page, and does nothing.
  expect(await login.finish()).toBe("none");
  expect(phone.saved()).toBeNull();
});

test("finish does nothing on another page", async () => {
  const tab = phone.openTab();
  expect(await open(tab).login.finish()).toBe("none");
  expect(tab.went).toEqual([]);
});

test.each([
  ["another state", { code: "abc", state: "wrong" }, "failed"],
  ["no state", { code: "abc" }, "failed"],
  ["an error with another state", { error: "access_denied", state: "wrong" }, "failed"],
])("finish refuses %s, and asks for no tokens", async (_name, answer, result) => {
  const tab = phone.openTab();
  const { login } = open(tab);
  await begin(tab, login);
  comeBack(tab, answer);
  expect(await login.finish()).toBe(result);
  expect(world.calls).toEqual([]);
  expect(tab.sessionStorage.all()).toBe("[]");
});

test.each([
  ["access_denied", "cancelled"],
  ["server_error", "failed"],
])("finish with the error %s says %s", async (error, result) => {
  const tab = phone.openTab();
  const { login } = open(tab);
  const asked = await begin(tab, login);
  comeBack(tab, { error, state: asked.get("state") ?? "" });
  expect(await login.finish()).toBe(result);
});

test("finish refuses a login that this tab didn't start", async () => {
  const tab = phone.openTab(`${ORIGIN}/callback?code=abc&state=xyz`);
  expect(await open(tab).login.finish()).toBe("failed");
  expect(world.calls).toEqual([]);
});

test.each([
  ["another nonce", { nonce: "wrong" }],
  ["another issuer", { iss: "https://elsewhere.example.com" }],
  ["another client", { aud: "somebody" }],
  ["an end more than 5 minutes ago", { exp: Date.UTC(2026, 11, 31, 23, 54) / 1000 }],
])("finish refuses an ID token with %s", async (_name, claims) => {
  const tab = phone.openTab();
  const { login } = open(tab);
  const asked = await begin(tab, login);
  world.claims = claims;
  comeBack(tab, { code: "abc", state: asked.get("state") ?? "" });
  expect(await login.finish()).toBe("failed");
  expect(phone.saved()).toBeNull();
});

test("a clock that is a little wrong doesn't stop a login", async () => {
  const tab = phone.openTab();
  const { login } = open(tab);
  const asked = await begin(tab, login);
  world.claims = { exp: Date.UTC(2026, 11, 31, 23, 56) / 1000 };
  comeBack(tab, { code: "abc", state: asked.get("state") ?? "" });
  expect(await login.finish()).toBe("leaving");
});

test("the token is kept until less than 60 seconds are left", async () => {
  const { login } = loggedInTab();
  const first = await login.token();
  vi.setSystemTime(Date.now() + 840_000);
  expect(await login.token()).toBe(first);
  expect(phone.saved()).toBe("refresh-2");
  vi.setSystemTime(Date.now() + 1);
  expect(await login.token()).not.toBe(first);
  expect(phone.saved()).toBe("refresh-3");
});

test("many calls at once renew once", async () => {
  const { login } = loggedInTab();
  const got = await Promise.all([login.token(), login.token(), login.token()]);
  expect(new Set(got).size).toBe(1);
  expect(world.calls).toHaveLength(1);
});

test("a refused token is renewed once, by those that were refused with it", async () => {
  const { login } = loggedInTab();
  const first = await login.token();
  const second = await login.token(first);
  expect(second).not.toBe(first);
  expect(await login.token(first)).toBe(second);
  expect(world.calls).toHaveLength(2);
});

test("two tabs take turns, and each uses the refresh token that is saved then", async () => {
  const one = loggedInTab();
  const two = loggedInTab();
  await Promise.all([one.login.token(), two.login.token()]);
  expect(world.calls.map((call) => call.form.get("refresh_token"))).toEqual([
    "refresh-1",
    "refresh-2",
  ]);
  expect(phone.saved()).toBe(world.good());
  expect([...phone.lockNames]).toEqual(["jmail.login"]);
  // Renewing isn't a login or a logout.
  expect(one.changed).not.toHaveBeenCalled();
  expect(two.changed).not.toHaveBeenCalled();
});

test("the old refresh token is kept if no new one came", async () => {
  const { login } = loggedInTab();
  world.next.set("/oauth2/token", () =>
    Response.json({ access_token: "secret-access", token_type: "Bearer", expires_in: 900 }),
  );
  expect(await login.token()).toBe("secret-access");
  expect(phone.saved()).toBe("refresh-1");
});

test("a clock that is far wrong doesn't lose the new refresh token", async () => {
  const { login } = loggedInTab();
  world.claims = { exp: 1 };
  expect(await login.token()).toBe("secret-access-2");
  expect(phone.saved()).toBe("refresh-2");
});

test("a login that Cognito ended is wiped", async () => {
  const { login, tab } = loggedInTab();
  tab.localStorage.setItem(SAVED, "used");
  await expect(login.token()).rejects.toBeInstanceOf(LoginEnded);
  expect(phone.saved()).toBeNull();
  expect(login.loggedIn()).toBe(false);
});

test.each<[string, () => Response]>([
  [
    "no network",
    () => {
      throw new TypeError("no network");
    },
  ],
  [
    "a timeout",
    () => {
      throw new DOMException("too slow", "TimeoutError");
    },
  ],
  ["a 429", () => Response.json({ error: "invalid_grant" }, { status: 429 })],
  ["a 500", () => Response.json({ error: "invalid_grant" }, { status: 500 })],
  ["a 503 that is a page", () => new Response("<h1>Busy</h1>", { status: 503 })],
  ["another error", () => Response.json({ error: "invalid_client" }, { status: 400 })],
  ["an answer that makes no sense", () => new Response("{", { status: 200 })],
])("%s never wipes the login, and the next try can work", async (_name, answer) => {
  const { login } = loggedInTab();
  world.next.set("/oauth2/token", answer);
  await expect(login.token()).rejects.toBeInstanceOf(LoginUnreachable);
  expect(phone.saved()).toBe("refresh-1");
  expect(await login.token()).toBe("secret-access-2");
});

test("calls to Cognito don't wait for ever", async () => {
  const signals: unknown[] = [];
  const tab = phone.openTab();
  const { login } = open({
    ...tab,
    fetch: (input, init) => {
      signals.push(init?.signal);
      return world.fetch(input, init);
    },
  });
  tab.localStorage.setItem(SAVED, world.give());
  await login.token();
  await login.logOut();
  expect(signals).toHaveLength(2);
  expect(signals.every((signal) => signal instanceof AbortSignal)).toBe(true);
});

test("logging out wipes the device first, then ends the login, then leaves", async () => {
  const { login, tab } = loggedInTab();
  await login.token();
  let atRevoke: string | null = "not asked";
  world.next.set("/oauth2/revoke", () => {
    atRevoke = phone.saved();
    return new Response(null, { status: 200 });
  });
  expect(await login.logOut()).toBe("leaving");
  expect(atRevoke).toBeNull();
  const call = world.calls.at(-1);
  expect(call?.form.get("token")).toBe("refresh-2");
  expect(call?.form.get("client_id")).toBe("madeup");
  expect(tab.went).toEqual([LOGOUT]);
  await expect(login.token()).rejects.toBeInstanceOf(LoginEnded);
});

test("logging out with no network works on this device, and goes nowhere", async () => {
  const { login, tab } = loggedInTab();
  world.next.set("/oauth2/revoke", () => {
    throw new TypeError("no network");
  });
  expect(await login.logOut()).toBe("unreached");
  expect(phone.saved()).toBeNull();
  expect(tab.went).toEqual([]);
});

test("Cognito failing at the logout counts as not reached", async () => {
  const { login, tab } = loggedInTab();
  world.next.set("/oauth2/revoke", () => new Response("", { status: 503 }));
  expect(await login.logOut()).toBe("unreached");
  expect(phone.saved()).toBeNull();
  expect(tab.went).toEqual([]);
});

test("a logout during a renewal ends the login that the renewal brought", async () => {
  const one = loggedInTab();
  const two = loggedInTab();
  const renewing = one.login.token();
  await two.login.logOut();
  await renewing;
  expect(world.calls.at(-1)?.form.get("token")).toBe("refresh-2");
  expect(phone.saved()).toBeNull();
  await expect(one.login.token()).rejects.toBeInstanceOf(LoginEnded);
});

test("a logout in one tab logs out the others", async () => {
  const one = loggedInTab();
  const two = loggedInTab();
  await two.login.token();
  await one.login.logOut();
  expect(two.changed).toHaveBeenCalledOnce();
  expect(two.login.loggedIn()).toBe(false);
  await expect(two.login.token()).rejects.toBeInstanceOf(LoginEnded);
  expect(one.changed).not.toHaveBeenCalled();
});

test("a login in one tab brings the others in, and never with somebody else's token", async () => {
  const two = loggedInTab();
  const old = await two.login.token();
  const tab = phone.openTab();
  const { login } = open(tab);
  const asked = await begin(tab, login);
  comeBack(tab, { code: "abc", state: asked.get("state") ?? "" });
  await login.finish();
  expect(two.changed).toHaveBeenCalled();
  expect(two.login.loggedIn()).toBe(true);
  expect(await two.login.token()).not.toBe(old);
});

test("a page that was asleep looks again", async () => {
  const { login, tab, changed } = loggedInTab();
  await login.token();
  tab.wake();
  expect(changed).toHaveBeenCalledOnce();
  await login.token();
  expect(world.calls).toHaveLength(2);
});

test("no error has a token in it", async () => {
  const { login } = loggedInTab();
  world.next.set("/oauth2/token", () =>
    Response.json({ access_token: "secret-access", id_token: "secret-id" }),
  );
  const error: unknown = await login.token().catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(LoginUnreachable);
  expect(error).toHaveProperty("message", "");
  expect(error).not.toHaveProperty("cause");
});
