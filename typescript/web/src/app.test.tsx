import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Thread } from "./core";
import {
  account,
  device,
  message,
  ORIGIN,
  PAGES,
  places,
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
  phone = device(world.fetch, world.live.Socket);
});

// Only the clock that keeps two fetches apart, as the tests wait with the other one.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] });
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
const nameOf = (one: Element) => one.getAttribute("aria-label") ?? one.textContent;
const buttons = () => screen.queryAllByRole("button").map(nameOf);
/** The button that gets the list again says whether it is busy. */
const refreshButton = () => buttons()[1];
async function logOut(): Promise<void> {
  await press("Menu");
  await press("Log out");
}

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
  expect(title()).toBe("Sweep");
  expect(screen.getByText("Kia ora")).toBeTruthy();
  expect(buttons()).toEqual([
    "Search",
    "Refresh",
    "Menu",
    "Choose: Kia ora",
    "Move: Kia ora",
    "Archive this one",
  ]);

  await logOut();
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
  expect(title()).toBe("Sweep");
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
  expect(title()).toBe("Sweep");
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
  await logOut();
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
  expect(await screen.findByRole("heading", { name: "Sweep" })).toBeTruthy();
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
const comeBack = (tab: Tab) =>
  after(() => {
    vi.advanceTimersByTime(2_000);
    tab.comeBack();
  });

/** An answer that the test gives when it wants to. */
function later(path = "/v1/startup", body: unknown = { accounts: newer(), places }, status = 200) {
  let give: ((answer: Response) => void) | undefined;
  const answer = new Promise<Response>((resolve) => {
    give = resolve;
  });
  world.next.set(path, () => answer);
  return () =>
    act(async () => {
      give?.(Response.json(body, { status }));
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
])("%s shows what is new, and leaves the focus alone", async (_name, refresh) => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  screen.getByRole("button", { name: "Refresh" }).focus();
  world.accounts = newer();
  await refresh(tab);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  expect(screen.queryByText("Kia ora")).toBeNull();
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Refresh");
});

test("nothing is asked for in a tab that nobody can see", async () => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  const away = vi.spyOn(page, "visibilityState", "get").mockReturnValue("hidden");
  await comeBack(tab);
  away.mockRestore();
  expect(asked()).toBe(1);
});

test("a tab with nobody logged in asks core for nothing when it comes back", async () => {
  const tab = phone.openTab();
  await show(tab);
  await comeBack(tab);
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
  expect(refreshButton()).toBe("Refresh");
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

test("a fetch when the user comes back is quiet, one at a time, and gives way to the button", async () => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  const slow = later();
  await comeBack(tab);
  await after(tab.focus);
  await comeBack(tab);
  expect(asked()).toBe(2);
  expect(refreshButton()).toBe("Refresh");
  await press("Refresh");
  expect(asked()).toBe(3);
  await slow();
  expect(screen.getByText("Kia ora")).toBeTruthy();
  world.accounts = newer();
  await comeBack(tab);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
});

test("a quiet fetch that fails says so, until one works", async () => {
  logInOnDevice();
  const tab = phone.openTab();
  await show(tab);
  world.next.set("/v1/startup", noAnswer);
  await comeBack(tab);
  expect(screen.getByText("Kia ora")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t refresh.");
  await comeBack(tab);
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
  await logOut();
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
/** Presses the link of an open thread that leaves it. */
const leave = () => after(() => fireEvent.click(document.querySelector(".back") ?? document.body));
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
  expect(title()).toBe("Sweep");
  expect(where(tab)).toBe("/");
  expect(document.activeElement).toBe(screen.getByRole("link", { name: /Kia ora/ }));
  await follow(/Kia ora/);
  await leave();
  expect(title()).toBe("Sweep");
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
  await leave();
  expect(title()).toBe("Sweep");
  expect(where(tab)).toBe("/");
});

test("an unknown address shows the inbox", async () => {
  logInOnDevice();
  await show(phone.openTab(`${ORIGIN}/nothing/here`));
  expect(title()).toBe("Sweep");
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
  await logOut();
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
  expect(title()).toBe("Sweep");
  expect(screen.queryByText("Swim on Tuesday?")).toBeNull();
});

test("a refresh and a thread that come at the same time both arrive", async () => {
  const tab = await showInbox();
  const inbox = later();
  await press("Refresh");
  const read = later(CALL, reading());
  await follow(/Kia ora/);
  await inbox();
  expect(screen.getByText("Loading…")).toBeTruthy();
  await read();
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await goBack(tab);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
  expect(refreshButton()).toBe("Refresh");
});

test("a thread that comes before a quiet fetch is done stays, and so does what was fetched", async () => {
  const tab = await showInbox();
  const inbox = later();
  await comeBack(tab);
  await follow(/Kia ora/);
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await inbox();
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await goBack(tab);
  expect(screen.getByText("Ata mārie")).toBeTruthy();
});

test.each([
  ["coming back to the tab", (tab: Tab) => comeBack(tab)],
  [
    "coming back from a window beside it",
    (tab: Tab) =>
      after(() => {
        vi.advanceTimersByTime(2_000);
        tab.focus();
      }),
  ],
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
  world.next.set(CALL, noAnswer);
  await refresh(tab);
  expect(asked()).toBe(3);
  expect(world.paths().filter((path) => path === CALL)).toHaveLength(3);
  changes.push(...watcher.takeRecords());
  watcher.disconnect();
  expect(changes).toEqual([]);
  expect(document.body.innerHTML).toBe(shown);
  expect(screen.getByTitle("Message from Someone")).toBe(frame);
  expect(document.activeElement).toBe(toggle);
  expect(scrolls.map((one) => one.mock.calls.length)).toEqual([0, 0]);
  vi.restoreAllMocks();
});

test("a quiet fetch that finds that the login has ended closes the thread", async () => {
  world.lifetime = 0;
  const tab = await showInbox();
  await follow(/Kia ora/);
  world.next.set("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  await comeBack(tab);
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

const MODIFY = "/v1/accounts/madeup1/threads:modify";
const LAST = "2026-12-30T00:15:00.123Z";
const read = { id: "kiaora", read: true, arrived: 1 };
const unread = { ...read, read: false };
const kiaOra = (changes: Partial<Thread> = {}) =>
  thread({ id: "kiaora", subject: "Kia ora", unread: true, lastAt: LAST, ...changes });
/** The inbox as core has it, with Kia ora and another that is unread. */
const inboxWith = (one: Thread) => {
  const threads = [one, thread({ id: "other", subject: "Other", unread: true })];
  return [account({ threads, unread: threads.filter((each) => each.unread).length })];
};
/** What core answers to a change. */
const answers = (changes: Partial<Thread>) => ({
  threads: [{ id: "kiaora", thread: kiaOra(changes) }],
});
const refusal = () => new Response(null, { status: 409 });
const UNMARKED = "Couldn’t mark that conversation as unread.";

/** Presses the one at the top. The messages have some of their own. */
const pressUnread = () =>
  after(() =>
    fireEvent.click(screen.getAllByRole("button", { name: "Mark unread" })[0] ?? document.body),
  );

/** The inbox with Kia ora unread. */
async function showUnread(messages = reading().messages, address = `${ORIGIN}/`): Promise<Tab> {
  logInOnDevice();
  world.accounts = inboxWith(kiaOra());
  world.reads.set("kiaora", { thread: kiaOra(), messages, more: false });
  const tab = phone.openTab(address);
  await show(tab);
  return tab;
}

/** Whether the inbox says that Kia ora is new, and how many are unread. */
function listed(): [isNew: boolean, title: string | null] {
  const link = screen.getByRole("link", { name: /Kia ora/ });
  const bold = link.classList.contains("unread");
  expect(within(link).queryByText("New") !== null).toBe(bold);
  return [bold, screen.getByRole("link", { name: /^Sweep/ }).textContent];
}
const NEW = [true, "Sweep 2 conversations, 2 unread"];
const OLD = [false, "Sweep 2 conversations, 1 unread"];

test("opening a thread marks it read, once, and the inbox follows with no other call", async () => {
  const tab = await showUnread();
  expect(listed()).toEqual(NEW);
  await follow(/Kia ora/);
  expect(world.changes).toEqual([read]);
  await goBack(tab);
  expect(listed()).toEqual(OLD);
  await follow(/Kia ora/);
  await comeBack(tab);
  expect(world.changes).toEqual([read]);
});

test("a thread that is read already isn't marked", async () => {
  await showInbox();
  await follow(/Kia ora/);
  expect(world.changes).toEqual([]);
});

test("a thread that didn't come isn't marked", async () => {
  const tab = await showUnread();
  world.next.set(CALL, noNetwork);
  await follow(/Kia ora/);
  await comeBack(tab);
  expect(world.changes).toEqual([]);
  await press("Try again");
  expect(world.changes).toEqual([read]);
});

test("a thread that opens in a tab nobody sees is marked when it is first looked at", async () => {
  const away = vi.spyOn(page, "visibilityState", "get").mockReturnValue("hidden");
  const tab = await showUnread(undefined, ORIGIN + PATH);
  expect(screen.getByText("Swim on Tuesday?")).toBeTruthy();
  await comeBack(tab);
  expect(world.changes).toEqual([]);
  away.mockRestore();
  await comeBack(tab);
  await comeBack(tab);
  expect(world.changes).toEqual([read]);
});

test("a thread that was left before anybody looked isn't marked", async () => {
  const away = vi.spyOn(page, "visibilityState", "get").mockReturnValue("hidden");
  const tab = await showUnread();
  await follow(/Kia ora/);
  await goBack(tab);
  away.mockRestore();
  await comeBack(tab);
  expect(world.changes).toEqual([]);
  expect(listed()).toEqual(NEW);
});

test("a suspect message that is unread waits for the user", async () => {
  const tab = await showUnread([
    message({ direction: "out" }),
    message({ suspect: true, read: false }),
    message({ suspect: true, participants: [] }),
  ]);
  await follow(/Kia ora/);
  await comeBack(tab);
  // The other is read already.
  await press(/^Unknown sender/);
  const [older, newest] = screen.getAllByRole("button", { name: "Show it anyway" });
  await after(() => fireEvent.click(older ?? document.body));
  expect(world.changes).toEqual([]);
  await after(() => fireEvent.click(newest ?? document.body));
  expect(world.changes).toEqual([]);
  expect(world.marks).toHaveLength(1);
});

test("a suspect message that is read, or one from the account, holds nothing back", async () => {
  await showUnread([
    message({ direction: "out", suspect: true }),
    message(),
    message({ suspect: true }),
  ]);
  await follow(/Kia ora/);
  expect(world.changes).toEqual([read]);
});

test("a thread isn't marked if the newest message to come in is too old to be among those that core gave", async () => {
  const tab = await showUnread([message({ direction: "out" })]);
  await follow(/Kia ora/);
  await comeBack(tab);
  expect(world.changes).toEqual([]);
});

test("the messages that are open stay open, and nothing on the page moves, when it is marked", async () => {
  const older = message({ read: false, content: { version: "1", body: { text: "Before" } } });
  await showUnread([message({ read: false }), older]);
  const answer = later(MODIFY, answers({ unread: false }));
  await follow(/Kia ora/);
  expect(screen.getByText("Before")).toBeTruthy();
  const shown = document.body.innerHTML;
  await answer();
  expect(document.body.innerHTML).toBe(shown);
});

test("a change shows before core has answered", async () => {
  const tab = await showUnread();
  const marked = later(MODIFY, answers({ unread: false }));
  await follow(/Kia ora/);
  await goBack(tab);
  expect(listed()).toEqual(OLD);
  await marked();
  expect(listed()).toEqual(OLD);
});

test("a mark that core refuses is put back, and nothing is said of it", async () => {
  const tab = await showUnread();
  world.next.set(MODIFY, refusal);
  await follow(/Kia ora/);
  expect(screen.queryByRole("alert")).toBeNull();
  await goBack(tab);
  expect(listed()).toEqual(NEW);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the inbox shows what core answers, and not what was asked for", async () => {
  const tab = await showUnread();
  // A newer message came in, so the thread is still unread.
  const newest = answers({ unread: true, preview: "Or on Wednesday?" });
  world.next.set(MODIFY, () => Response.json(newest));
  await follow(/Kia ora/);
  await goBack(tab);
  expect(listed()).toEqual(NEW);
  expect(screen.getByText("Or on Wednesday?")).toBeTruthy();
});

test("Mark unread returns to the inbox, where the thread is new, and leaves it alone", async () => {
  const tab = await showUnread();
  await follow(/Kia ora/);
  await pressUnread();
  expect(where(tab)).toBe("/");
  expect(listed()).toEqual(NEW);
  await comeBack(tab);
  expect(listed()).toEqual(NEW);
  expect(world.changes).toEqual([read, unread]);
  await follow(/Kia ora/);
  await goBack(tab);
  expect(world.changes).toEqual([read, unread, read]);
  expect(listed()).toEqual(OLD);
});

test("Mark unread in a tab that opened at the thread, and then Back, marks it read again", async () => {
  const tab = await showUnread(undefined, ORIGIN + PATH);
  await pressUnread();
  expect(listed()).toEqual(NEW);
  await after(tab.history.back);
  expect(where(tab)).toBe(PATH);
  expect(world.changes).toEqual([read, unread, read]);
});

test("Mark unread at once goes to core after the mark that opening made", async () => {
  await showUnread();
  const marked = later(MODIFY, answers({ unread: false }));
  await follow(/Kia ora/);
  await pressUnread();
  expect(world.changes).toEqual([read]);
  expect(listed()).toEqual(NEW);
  const last = later(MODIFY, answers({ unread: true }));
  await marked();
  expect(world.changes).toEqual([read, unread]);
  expect(listed()).toEqual(NEW);
  await last();
  expect(listed()).toEqual(NEW);
});

test("Mark unread is sent even if the mark before it failed", async () => {
  await showUnread();
  const refused = later(MODIFY, {}, 409);
  await follow(/Kia ora/);
  await pressUnread();
  await refused();
  expect(world.changes).toEqual([read, unread]);
  expect(listed()).toEqual(NEW);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a thread opened again before core has answered is marked read, whatever core said of it", async () => {
  const tab = await showUnread();
  await follow(/Kia ora/);
  const slow = later(MODIFY, answers({ unread: true }));
  await pressUnread();
  // Core gives the thread as it was before the change.
  await follow(/Kia ora/);
  await slow();
  expect(world.changes).toEqual([read, unread, read]);
  await goBack(tab);
  expect(listed()).toEqual(OLD);
});

test.each<[string, () => Response]>([
  ["refuses", refusal],
  ["has no such thread", () => Response.json({ threads: [{ id: "kiaora", problem: "notFound" }] })],
])("Mark unread that core %s is put back, and the inbox says so", async (_name, given) => {
  const tab = await showUnread();
  await follow(/Kia ora/);
  world.next.set(MODIFY, given);
  await pressUnread();
  expect(listed()).toEqual(OLD);
  expect(screen.getByRole("alert").textContent).toBe(UNMARKED);
  // A check by itself doesn't take it away before anybody has read it.
  await comeBack(tab);
  expect(screen.getByRole("alert").textContent).toBe(UNMARKED);
  await press("Refresh");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("opening a thread takes the notice away", async () => {
  const tab = await showUnread();
  await follow(/Kia ora/);
  world.next.set(MODIFY, refusal);
  await pressUnread();
  await follow(/Kia ora/);
  await goBack(tab);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a thread that no message came to can't be marked unread", async () => {
  await showUnread([message({ direction: "out" })]);
  await follow(/Kia ora/);
  expect(screen.queryByRole("button", { name: "Mark unread" })).toBeNull();
});

test("a change that finds that the login has ended closes the mail", async () => {
  world.lifetime = 0;
  await showUnread();
  // The thread itself comes with the token before.
  world.next.set(CALL, () => {
    world.next.set("/oauth2/token", () =>
      Response.json({ error: "invalid_grant" }, { status: 400 }),
    );
    return Response.json(world.reads.get("kiaora"));
  });
  await follow(/Kia ora/);
  expect(screen.getByRole("alert").textContent).toBe("Your login has ended. Log in again.");
});

test("a change that is answered after logging out shows nothing", async () => {
  await showUnread();
  await follow(/Kia ora/);
  const slow = later(MODIFY, answers({ unread: true }));
  await pressUnread();
  await logOut();
  await slow();
  expect(title()).toBe("jmail");
  expect(screen.queryByRole("alert")).toBeNull();
});

const before = () => ({ accounts: inboxWith(kiaOra()), places });
const refreshes = [
  ["a refresh", () => press("Refresh")],
  ["a check by itself", (tab: Tab) => comeBack(tab)],
] as const;

test.each(refreshes)(
  "%s that began before a change, and comes after core's answer, doesn't undo it",
  async (_name, refresh) => {
    const tab = await showUnread();
    const inbox = later("/v1/startup", before());
    await refresh(tab);
    await follow(/Kia ora/);
    await goBack(tab);
    await inbox();
    expect(listed()).toEqual(OLD);
    expect(refreshButton()).toBe("Refresh");
  },
);

test.each(refreshes)(
  "%s that comes while a change waits for its answer doesn't undo it",
  async (_name, refresh) => {
    const tab = await showUnread();
    const inbox = later("/v1/startup", before());
    await refresh(tab);
    const marked = later(MODIFY, answers({ unread: false }));
    await follow(/Kia ora/);
    await goBack(tab);
    await inbox();
    expect(listed()).toEqual(OLD);
    expect(refreshButton()).toBe("Refresh");
    await marked();
    expect(listed()).toEqual(OLD);
  },
);

test.each(refreshes)(
  "%s that began while a change waited doesn't undo it",
  async (_name, refresh) => {
    const tab = await showUnread();
    const marked = later(MODIFY, answers({ unread: false }));
    await follow(/Kia ora/);
    await goBack(tab);
    const inbox = later("/v1/startup", before());
    await refresh(tab);
    await marked();
    expect(listed()).toEqual(OLD);
    await inbox();
    expect(listed()).toEqual(OLD);
    expect(refreshButton()).toBe("Refresh");
  },
);

test("a refresh that has the change already doesn't count it twice", async () => {
  const tab = await showUnread();
  const marked = later(MODIFY, answers({ unread: false }));
  await follow(/Kia ora/);
  await goBack(tab);
  const inbox = later("/v1/startup", { accounts: inboxWith(kiaOra({ unread: false })), places });
  await press("Refresh");
  await inbox();
  expect(listed()).toEqual(OLD);
  await marked();
  expect(listed()).toEqual(OLD);
});

test("a refresh that began after core's answer is believed in full", async () => {
  const tab = await showUnread();
  await follow(/Kia ora/);
  await goBack(tab);
  // It was marked unread on another device.
  world.accounts = inboxWith(kiaOra());
  await comeBack(tab);
  expect(listed()).toEqual(NEW);
});

test("a message that came in after core's answer shows, though the refresh began before it", async () => {
  const tab = await showUnread();
  const withReply = kiaOra({ lastAt: "2026-12-30T00:20:00Z", preview: "Or on Wednesday?" });
  const inbox = later("/v1/startup", { accounts: inboxWith(withReply), places });
  await comeBack(tab);
  await follow(/Kia ora/);
  await goBack(tab);
  world.accounts = inboxWith(withReply);
  await inbox();
  expect(listed()[0]).toBe(NEW[0]);
  expect(screen.getByText("Or on Wednesday?")).toBeTruthy();
  // The count comes with the next answer, as this one may or may not have the read mark.
  await press("Refresh");
  expect(listed()).toEqual(NEW);
});

test("a change that fails after a refresh leaves what the refresh brought", async () => {
  const tab = await showUnread();
  const refused = later(MODIFY, {}, 409);
  await follow(/Kia ora/);
  await goBack(tab);
  world.accounts = inboxWith(kiaOra({ preview: "Newer" }));
  await press("Refresh");
  expect(listed()).toEqual(OLD);
  await refused();
  expect(listed()).toEqual(NEW);
  expect(screen.getByText("Newer")).toBeTruthy();
});

test("a refresh that fails after a change leaves the change", async () => {
  const tab = await showUnread();
  const inbox = later("/v1/startup", {}, 500);
  await press("Refresh");
  await follow(/Kia ora/);
  await goBack(tab);
  await inbox();
  expect(listed()).toEqual(OLD);
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t refresh.");
  expect(refreshButton()).toBe("Refresh");
});

test("a change during a refresh leaves the refresh going", async () => {
  const tab = await showUnread();
  const inbox = later("/v1/startup", before());
  await press("Refresh");
  await follow(/Kia ora/);
  await goBack(tab);
  expect(refreshButton()).toBe("Refreshing…");
  await inbox();
  expect(refreshButton()).toBe("Refresh");
});
