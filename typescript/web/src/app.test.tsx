import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import {
  account,
  device,
  message,
  ORIGIN,
  PAGES,
  SAVED,
  services,
  type Tab,
  thread,
} from "./fakes";
import { createSession } from "./session";

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;

beforeEach(() => {
  world = services();
  phone = device(world.fetch);
});

// Only the clock of the checks for new mail, as the tests wait with the other one.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const noNetwork = () => {
  throw new TypeError("no network");
};

async function show(tab: Tab) {
  const session = createSession(page, tab);
  const shown = render(<App session={session} />);
  await act(session.open);
  return shown;
}

function logInOnDevice(): void {
  phone.openTab().localStorage.setItem(SAVED, world.give());
}

async function press(name: string | RegExp): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
    // The work behind a button takes many small steps.
    await new Promise((done) => {
      setTimeout(done, 20);
    });
  });
}

const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const buttons = () => screen.queryAllByRole("button").map((button) => button.textContent);

test("it says that it is loading", () => {
  render(<App session={createSession(page, phone.openTab())} />);
  expect(screen.getByRole("status").textContent).toBe("Loading…");
});

test("logged out: only the name and the button, which goes to the login page", async () => {
  const tab = phone.openTab();
  const { container } = await show(tab);
  expect(title()).toBe("jmail");
  expect(container.textContent).toBe("jmailLog in");
  expect(document.activeElement).toBe(screen.getByRole("heading"));
  await press("Log in");
  expect(tab.went[0]).toContain(`${PAGES}/oauth2/authorize?`);
});

test("the whole way: log in, see the inbox, log out, with no token anywhere it can be read", async () => {
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    vi.spyOn(console, level),
  );
  const seen: string[] = [];
  const tab = phone.openTab();
  const look = () =>
    seen.push(
      phone.all(),
      tab.sessionStorage.all(),
      document.documentElement.outerHTML,
      tab.location.href,
      ...tab.went,
    );

  await show(tab);
  await press("Log in");
  look();
  const asked = new URL(tab.went[0] ?? "").searchParams;
  world.nonce = asked.get("nonce") ?? "";
  cleanup();

  tab.goTo(`${ORIGIN}/callback?code=abc&state=${asked.get("state") ?? ""}`);
  await show(tab);
  look();
  expect(tab.went.at(-1)).toContain(`${PAGES}/logout?`);
  expect(screen.getByRole("status")).toBeTruthy();
  cleanup();

  await show(tab);
  look();
  expect(title()).toBe("Inbox");
  expect(screen.getByText("Kia ora")).toBeTruthy();
  expect(buttons()).toEqual(["Refresh", "Log out"]);

  await press("Log out");
  look();
  expect(title()).toBe("jmail");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(tab.went.at(-1)).toContain(`${PAGES}/logout?`);
  expect(phone.saved()).toBeNull();

  seen.push(JSON.stringify(logs.flatMap((log) => log.mock.calls)));
  expect(world.tokens).toHaveLength(4);
  for (const token of world.tokens) {
    expect(seen.filter((text) => text.includes(token))).toEqual([]);
  }
});

test("a login that didn't finish shows the login page, and why", async () => {
  await show(phone.openTab(`${ORIGIN}/callback?code=abc&state=xyz`));
  expect(title()).toBe("jmail");
  expect(screen.getByRole("alert").textContent).toBe("Logging in didn't work. Try again.");
  expect(buttons()).toEqual(["Log in"]);
});

test("a link to a false login does nothing to somebody who is logged in", async () => {
  logInOnDevice();
  await show(phone.openTab(`${ORIGIN}/callback?code=abc&state=xyz`));
  expect(title()).toBe("Inbox");
});

test("a login that has ended says so", async () => {
  phone.openTab().localStorage.setItem(SAVED, "used");
  await show(phone.openTab());
  expect(screen.getByRole("alert").textContent).toBe("Your login has ended. Log in again.");
});

test("no network: still logged in, and trying again can work", async () => {
  logInOnDevice();
  world.next.set("/oauth2/token", noNetwork);
  await show(phone.openTab());
  expect(title()).toBe("Can't reach jmail");
  expect(buttons()).toEqual(["Try again", "Log out"]);
  expect(phone.saved()).toBe("refresh-1");
  await press("Try again");
  expect(title()).toBe("Inbox");
});

test("no settings: there is no way to log out yet, and trying again can work", async () => {
  world.next.set("/settings.madeup.json", noNetwork);
  await show(phone.openTab());
  expect(title()).toBe("Can't reach jmail");
  expect(buttons()).toEqual(["Try again"]);
  await press("Try again");
  expect(buttons()).toEqual(["Log in"]);
});

test("a login with no account can only log out", async () => {
  logInOnDevice();
  world.next.set("/v1/startup", () => new Response(null, { status: 403 }));
  await show(phone.openTab());
  expect(title()).toBe("This login has no jmail account");
  expect(buttons()).toEqual(["Log out"]);
});

test("logging out with no network says that it is only on this device", async () => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  world.next.set("/oauth2/revoke", noNetwork);
  await press("Log out");
  expect(title()).toBe("jmail");
  expect(screen.getByRole("alert").textContent).toContain("You are logged out on this device.");
  expect(tab.went).toEqual([]);
});

test("a tab follows a login and a logout in another", async () => {
  await show(phone.openTab());
  const other = phone.openTab().localStorage;
  await act(async () => {
    other.setItem(SAVED, world.give());
  });
  expect(await screen.findByRole("heading", { name: "Inbox" })).toBeTruthy();
  await act(async () => {
    other.removeItem(SAVED);
  });
  expect(await screen.findByRole("button", { name: "Log in" })).toBeTruthy();
});

const newer = () => [account({ threads: [thread({ subject: "Ata mārie" })] })];
const noAnswer = () => new Response(null, { status: 500 });
const after = (what: () => void) =>
  act(async () => {
    what();
    await new Promise((done) => {
      setTimeout(done, 20);
    });
  });
const comeBack = (tab: Tab) => after(tab.comeBack);
const halfAMinute = () => after(() => vi.advanceTimersByTime(30_000));

/** An answer that the test gives when it wants to. */
function later(path = "/v1/startup", body: unknown = { accounts: newer() }) {
  let give: ((answer: Response) => void) | undefined;
  const answer = new Promise<Response>((resolve) => {
    give = resolve;
  });
  world.next.set(path, () => answer);
  return () =>
    act(async () => {
      give?.(Response.json(body));
      await new Promise((done) => {
        setTimeout(done, 20);
      });
    });
}

const asked = () => world.paths().filter((path) => path === "/v1/startup").length;

test.each([
  ["the button", () => press("Refresh")],
  ["coming back to the tab", (tab: Tab) => comeBack(tab)],
  ["coming back from a window beside it", (tab: Tab) => after(tab.focus)],
  ["half a minute", () => halfAMinute()],
])("%s shows what is new, and leaves the focus alone", async (_name, refresh) => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  screen.getByRole("button", { name: "Refresh" }).focus();
  world.accounts = newer();
  await refresh(tab);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  expect(screen.queryByText("Kia ora")).toBeNull();
  expect(document.activeElement?.textContent).toBe("Refresh");
});

test("nothing is asked for in a tab that nobody can see", async () => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  const away = vi.spyOn(page, "visibilityState", "get").mockReturnValue("hidden");
  await comeBack(tab);
  await halfAMinute();
  away.mockRestore();
  expect(asked()).toBe(1);
});

test("a tab with nobody logged in asks core for nothing when it comes back", async () => {
  const tab = phone.openTab();
  await show(tab);
  await comeBack(tab);
  await halfAMinute();
  expect(asked()).toBe(0);
});

test("there is one refresh at a time, and the old list shows until it is done", async () => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  const answer = later();
  await press("Refresh");
  await press("Refreshing…");
  await comeBack(tab);
  expect(asked()).toBe(2);
  expect(screen.getByText("Kia ora")).toBeTruthy();
  await answer();
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  expect(buttons()).toEqual(["Refresh", "Log out"]);
});

test("a refresh that fails keeps the list and says so, until one works", async () => {
  logInOnDevice();
  await show(phone.openTab());
  world.next.set("/v1/startup", noAnswer);
  await press("Refresh");
  expect(screen.getByText("Kia ora")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t refresh.");
  await press("Refresh");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a check by itself is quiet, one at a time, and gives way to the button", async () => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  const slow = later();
  await halfAMinute();
  await after(tab.focus);
  await halfAMinute();
  expect(asked()).toBe(2);
  expect(buttons()).toEqual(["Refresh", "Log out"]);
  await press("Refresh");
  expect(asked()).toBe(3);
  await slow();
  expect(screen.getByText("Kia ora")).toBeTruthy();
  world.accounts = newer();
  await halfAMinute();
  expect(screen.getByText("Ata mārie")).toBeTruthy();
});

test("a check by itself that fails says so, until one works", async () => {
  logInOnDevice();
  await show(phone.openTab());
  world.next.set("/v1/startup", noAnswer);
  await halfAMinute();
  expect(screen.getByText("Kia ora")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t refresh.");
  await halfAMinute();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a refresh finds that the login has ended, and the mail goes", async () => {
  logInOnDevice();
  world.lifetime = 0;
  await show(phone.openTab());
  world.next.set("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  await press("Refresh");
  expect(screen.getByRole("alert").textContent).toBe("Your login has ended. Log in again.");
  expect(screen.queryByText("Kia ora")).toBeNull();
});

test("an answer that comes after logging out shows nothing", async () => {
  logInOnDevice();
  await show(phone.openTab());
  const answer = later();
  await press("Refresh");
  await press("Log out");
  await answer();
  expect(title()).toBe("jmail");
  expect(screen.queryByText("Ata mārie")).toBeNull();
});

test("mail is never saved on the device", async () => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  await press("Refresh");
  expect(phone.all() + tab.sessionStorage.all()).not.toContain("Kia ora");
});

const PATH = "/threads/madeup1/kiaora";
const CALL = "/v1/accounts/madeup1/threads/kiaora";
const reading = (text = "Swim on Tuesday?") => ({
  thread: thread({ id: "kiaora", subject: "Kia ora" }),
  messages: [message({ content: { version: "1", body: { text } } })],
  more: false,
});
const follow = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("link", { name }));
    await new Promise((done) => {
      setTimeout(done, 20);
    });
  });
const goBack = (tab: Tab) =>
  act(async () => {
    tab.history.back();
  });
const where = (tab: Tab) => new URL(tab.location.href).pathname;

async function showInbox(): Promise<Tab> {
  logInOnDevice();
  world.reads.set("kiaora", reading());
  const tab = phone.openTab();
  await show(tab);
  return tab;
}

test("a thread opens at an address of its own, and Back and the link return to the inbox", async () => {
  const tab = await showInbox();
  await follow(/Kia ora/);
  expect(where(tab)).toBe(PATH);
  expect(title()).toBe("Kia ora");
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await goBack(tab);
  expect(title()).toBe("Inbox");
  expect(where(tab)).toBe("/");
  expect(document.activeElement).toBe(screen.getByRole("link", { name: /Kia ora/ }));
  await follow(/Kia ora/);
  await follow("Inbox");
  expect(title()).toBe("Inbox");
  expect(where(tab)).toBe("/");
  // The inbox was not fetched again for any of it.
  expect(asked()).toBe(1);
});

test("the inbox is where it was", async () => {
  const tab = await showInbox();
  // Newer browsers return a promise, which must not reach React.
  const to = vi.fn<(left: number, top: number) => Promise<void>>(async () => undefined);
  vi.stubGlobal("scrollTo", to);
  vi.spyOn(window, "scrollY", "get").mockReturnValue(340);
  fireEvent.scroll(window);
  await follow(/Kia ora/);
  expect(to).toHaveBeenLastCalledWith(0, 0);
  fireEvent.scroll(window);
  await goBack(tab);
  expect(to).toHaveBeenLastCalledWith(0, 340);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a page that opens at a thread's address shows it, and the link leads to the inbox", async () => {
  logInOnDevice();
  world.reads.set("kiaora", reading());
  const tab = phone.openTab(ORIGIN + PATH);
  await show(tab);
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await follow("Inbox");
  expect(title()).toBe("Inbox");
  expect(where(tab)).toBe("/");
});

test("an unknown address shows the inbox", async () => {
  logInOnDevice();
  await show(phone.openTab(`${ORIGIN}/nothing/here`));
  expect(title()).toBe("Inbox");
});

test("a thread's address with nobody logged in shows the login, and is gone from the bar", async () => {
  const tab = phone.openTab(ORIGIN + PATH);
  await show(tab);
  expect(buttons()).toEqual(["Log in"]);
  expect(where(tab)).toBe("/");
});

test("logging out takes the thread from the page and the address", async () => {
  const tab = await showInbox();
  await follow(/Kia ora/);
  await press("Log out");
  expect(title()).toBe("jmail");
  expect(where(tab)).toBe("/");
  expect(document.body.textContent).not.toContain("Swim");
});

test("a thread that isn't there says so", async () => {
  await showInbox();
  world.reads.clear();
  await follow(/Kia ora/);
  expect(screen.getByRole("alert").textContent).toBe("This conversation isn’t there any more.");
});

test("no connection to a thread: trying again can work", async () => {
  await showInbox();
  world.next.set(CALL, noNetwork);
  await follow(/Kia ora/);
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get this conversation.");
  await press("Try again");
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
});

test("opening a thread finds that the login has ended", async () => {
  world.lifetime = 0;
  const tab = await showInbox();
  world.next.set("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  await follow(/Kia ora/);
  expect(title()).toBe("jmail");
  expect(screen.getByRole("alert").textContent).toBe("Your login has ended. Log in again.");
  expect(where(tab)).toBe("/");
});

test("an account that core refuses says so", async () => {
  await showInbox();
  world.next.set(CALL, () => new Response(null, { status: 403 }));
  await follow(/Kia ora/);
  expect(title()).toBe("This login has no jmail account");
});

test("a message can find that core refuses the account", async () => {
  await showInbox();
  const read = reading();
  world.reads.set("kiaora", {
    ...read,
    messages: [
      ...read.messages,
      message({ id: "old", participants: [], content: { version: "1" } }),
    ],
  });
  await follow(/Kia ora/);
  world.next.set(
    "/v1/accounts/madeup1/messages/old/content/1",
    () => new Response(null, { status: 403 }),
  );
  await press(/^Unknown sender/);
  expect(title()).toBe("This login has no jmail account");
});

test("asking for links can find that the login has ended", async () => {
  world.lifetime = 0;
  await showInbox();
  const file = { id: "a", role: "attachment" as const, name: "a.xlsx", mediaType: "a/b", size: 1 };
  world.reads.set("kiaora", { ...reading(), messages: [message({ files: [file], fileCount: 1 })] });
  await follow(/Kia ora/);
  world.next.set("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  await press(/^a.xlsx/);
  expect(screen.getByRole("alert").textContent).toBe("Your login has ended. Log in again.");
});

test("a thread that comes late doesn't take the place of the inbox", async () => {
  const tab = await showInbox();
  const answer = later(CALL, reading());
  await follow(/Kia ora/);
  await goBack(tab);
  await answer();
  expect(title()).toBe("Inbox");
  expect(screen.queryByText("Swim on Tuesday?")).toBeNull();
});

test("a refresh and a thread that come at the same time both arrive", async () => {
  const tab = await showInbox();
  const inbox = later();
  await press("Refresh");
  const read = later(CALL, reading());
  await follow(/Kia ora/);
  await inbox();
  expect(screen.getByRole("status").textContent).toBe("Loading…");
  await read();
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await goBack(tab);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  expect(buttons()).toEqual(["Refresh", "Log out"]);
});

test("a thread that comes before a check by itself is done stays, and so does the check", async () => {
  const tab = await showInbox();
  const inbox = later();
  await halfAMinute();
  await follow(/Kia ora/);
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await inbox();
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await goBack(tab);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
});

test.each([
  ["half a minute", () => halfAMinute()],
  ["coming back to the tab", (tab: Tab) => comeBack(tab)],
  ["coming back from a window beside it", (tab: Tab) => after(tab.focus)],
])("%s leaves an open thread as it is", async (_name, refresh) => {
  const tab = await showInbox();
  const read = reading();
  const [first = message()] = read.messages;
  const html = { version: "1", body: { text: "Hi", html: "<p>Hi</p>" } };
  const older = message({ participants: [], content: { version: "1", body: { text: "Before" } } });
  world.reads.set("kiaora", { ...read, messages: [{ ...first, content: html }, older] });
  await follow(/Kia ora/);
  const toggle = screen.getByRole("button", { name: /^Unknown sender/ });
  await press(/^Unknown sender/);
  toggle.focus();
  const frame = screen.getByTitle("Message from Someone");
  const shown = document.body.innerHTML;
  const scrolls = [vi.spyOn(window, "scrollTo"), vi.spyOn(Element.prototype, "scrollIntoView")];
  const changes: MutationRecord[] = [];
  const watcher = new MutationObserver((list) => changes.push(...list));
  watcher.observe(document.body, { subtree: true, childList: true, attributes: true });

  world.accounts = newer();
  await refresh(tab);
  world.next.set("/v1/startup", noAnswer);
  await refresh(tab);
  expect(asked()).toBe(3);
  expect(world.paths().filter((path) => path === CALL)).toHaveLength(1);
  changes.push(...watcher.takeRecords());
  watcher.disconnect();
  expect(changes).toEqual([]);
  expect(document.body.innerHTML).toBe(shown);
  expect(screen.getByTitle("Message from Someone")).toBe(frame);
  expect(document.activeElement).toBe(toggle);
  expect(scrolls.map((one) => one.mock.calls.length)).toEqual([0, 0]);
  vi.restoreAllMocks();
});

test("a check by itself that finds that the login has ended closes the thread", async () => {
  world.lifetime = 0;
  await showInbox();
  await follow(/Kia ora/);
  world.next.set("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  await halfAMinute();
  expect(screen.getByRole("alert").textContent).toBe("Your login has ended. Log in again.");
  expect(document.body.textContent).not.toContain("Swim");
});

test("a thread is never saved on the device, or in the browser's history", async () => {
  const tab = await showInbox();
  await follow(/Kia ora/);
  const kept = phone.all() + tab.sessionStorage.all() + JSON.stringify(tab.history.state);
  expect(kept).not.toContain("Kia ora");
  expect(kept).not.toContain("Swim");
  expect(document.title).not.toContain("Kia ora");
});
