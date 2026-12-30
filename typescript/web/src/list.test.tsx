import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Account } from "./core";
import { account, thread } from "./fakes";
import { keepLeft, ListPage } from "./list";
import { listAt, SWEEP } from "./lists";
import type { Told } from "./session";

afterEach(cleanup);

const nothing = () => undefined;
const opened = vi.fn<(path: string) => void>();
const moved = vi.fn<(at: object, thread: object, place: string) => void>();
const canMoveTo = new Set(["now", "listen", "desk", "think", "archive"]);

function show(
  accounts: Account[],
  state: {
    path?: string;
    none?: boolean;
    refreshing?: boolean;
    failed?: boolean;
    problem?: Told;
  } = {},
) {
  return render(
    <ListPage
      list={listAt(state.path) ?? SWEEP}
      accounts={accounts.map(({ id, name, totals, inbox }) => ({
        id,
        name,
        unread: totals.inbox.unread,
        page: state.none ? undefined : inbox,
      }))}
      now={new Date()}
      refreshing={state.refreshing ?? false}
      failed={state.failed ?? false}
      problem={state.problem}
      canMoveTo={canMoveTo}
      left={keepLeft()("inbox")}
      onGo={opened}
      onMove={moved}
      onAgain={nothing}
    />,
  );
}

const rows = () => screen.getAllByRole("listitem");
const row = (changes: Parameters<typeof thread>[0]) => {
  show([account({ threads: [thread(changes)] })]);
  const [only] = rows();
  if (!only) {
    throw new Error("there is no row");
  }
  return only;
};

test("each thread has who, how many messages, when, what about, and how it starts", () => {
  const lastAt = new Date(Date.now() - 400 * 86_400_000).toISOString();
  const shown = row({
    people: [
      { kind: "email", value: "moana@example.com", name: "Moana" },
      { kind: "email", value: "tama@example.com" },
    ],
    count: 3,
    subject: "Still on for Tuesday?",
    preview: "Kia ora!",
    lastAt,
  });
  expect(shown.textContent).toContain("Moana, tama@example.com");
  expect(within(shown).getByText("3 messages")).toBeTruthy();
  expect(within(shown).getByText("Still on for Tuesday?")).toBeTruthy();
  expect(within(shown).getByText("Kia ora!")).toBeTruthy();
  expect(shown.querySelector("time")?.dateTime).toBe(lastAt);
  expect(shown.querySelector(".mark")?.textContent).toBe("M");
  expect(shown.querySelector(".mark")?.getAttribute("aria-hidden")).toBe("true");
});

test("one message has no count, and nothing to say has no line", () => {
  const shown = row({ count: 1, preview: "" });
  expect(shown.querySelector(".count")).toBeNull();
  expect(shown.querySelector(".preview")).toBeNull();
});

test("only an unread thread says that it is new", () => {
  show([account({ unread: 1, threads: [thread({ unread: true }), thread({ unread: false })] })]);
  expect(rows().map((one) => within(one).queryByText("New") !== null)).toEqual([true, false]);
});

test.each([
  ["an empty subject", ""],
  ["a subject that nobody can see", " \u200B"],
])("%s says so", (_name, subject) => {
  expect(within(row({ subject })).getByText("(no subject)")).toBeTruthy();
});

test("a thread with nobody in it says so", () => {
  expect(row({ people: [] }).textContent).toContain("Unknown sender");
});

test("what a message says is only text, and can't turn what is beside it around", () => {
  const evil = '<img src=x onerror="alert(1)">\u202E';
  const shown = row({
    subject: evil,
    preview: evil,
    people: [{ kind: "email", value: "x@example.com", name: evil }],
  });
  expect(shown.querySelectorAll("img")).toHaveLength(0);
  expect([...shown.querySelectorAll("bdi")].map((one) => one.textContent)).toEqual([
    evil,
    evil,
    evil,
  ]);
});

test("an empty list says so", () => {
  show([account()]);
  expect(screen.getByText("There’s nothing here.")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
});

test("it says when there are older ones", () => {
  show([account({ threads: [thread(), thread()], more: true })]);
  expect(screen.getByText("These are the newest 2. Older ones aren’t shown yet.")).toBeTruthy();
  cleanup();
  show([account({ threads: [thread()] })]);
  expect(screen.queryByText(/newest/)).toBeNull();
});

test("several accounts are each under their name", () => {
  show([
    account({ id: "one", name: "Home", unread: 2, threads: [thread({ subject: "At home" })] }),
    account({ id: "two", name: "Club" }),
  ]);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sweep");
  expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual([
    "Home 2 unread",
    "Club",
  ]);
  const home = screen.getByRole("region", { name: "Home 2 unread" });
  expect(within(home).getByText("At home")).toBeTruthy();
});

test("only Sweep says how many are unread", () => {
  show([account({ id: "one", name: "Home", unread: 2 }), account({ id: "two", name: "Club" })], {
    path: "/now",
  });
  expect(screen.getAllByRole("heading").map((one) => one.textContent)).toEqual([
    "Now",
    "Home",
    "Club",
  ]);
});

test("a refresh that failed says so, over the list as it was", () => {
  show([account({ threads: [thread()] })], { failed: true });
  expect(screen.getByRole("alert").textContent).toBe(
    "Couldn’t refresh. This is the list as it was.",
  );
  expect(rows()).toHaveLength(1);
});

test("a list that hasn't come says so, and one that couldn't come can be asked for again", () => {
  show([account()], { path: "/now", none: true });
  expect(screen.getByRole("status").textContent).toBe("Loading…");
  expect(screen.queryByText("There’s nothing here.")).toBeNull();
  cleanup();
  show([account()], { path: "/now", none: true, failed: true });
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get this list.");
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});

const links = (name: string) =>
  within(screen.getByRole("navigation", { name }))
    .getAllByRole("link")
    .map((one) => [one.textContent, one.getAttribute("href"), one.getAttribute("aria-current")]);

test("Waiting and Everything have their parts, and the others have none", () => {
  show([account()]);
  expect(screen.queryByRole("navigation")).toBeNull();
  cleanup();
  show([account()], { path: "/waiting/desk" });
  expect(links("Waiting")).toEqual([
    ["Listen", "/waiting/listen", null],
    ["Desk", "/waiting/desk", "page"],
    ["Think", "/waiting/think", null],
  ]);
  cleanup();
  show([account()], { path: "/everything" });
  expect(links("Everything")).toEqual([
    ["All", "/everything", "page"],
    ["Unread", "/everything/unread", null],
    ["Archive", "/everything/archive", null],
    ["Trash", "/everything/trash", null],
    ["Spam", "/everything/spam", null],
  ]);
});

test("in Everything each thread says where it is, unless the app doesn't know the place", () => {
  const threads = ["inbox", "desk", "madeup"].map((place) => thread({ place }));
  show([account({ threads })], { path: "/everything" });
  expect(rows().map((one) => one.querySelector(".where")?.textContent)).toEqual([
    "In Sweep",
    "In Desk",
    undefined,
  ]);
  cleanup();
  show([account({ threads })]);
  expect(document.querySelector(".where")).toBeNull();
});

const moveOf = (subject: string) => screen.getByRole("button", { name: `Move: ${subject}` });
const places = () => screen.queryAllByRole("group", { name: "Move to" });

test("Move opens the row of places over its card, and only one is open", () => {
  show([account({ threads: [thread({ subject: "A" }), thread({ subject: "B", place: "desk" })] })]);
  expect(places()).toEqual([]);
  fireEvent.click(moveOf("A"));
  expect(moveOf("A").getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(moveOf("B"));
  expect(places()).toHaveLength(1);
  expect(moveOf("A").getAttribute("aria-expanded")).toBe("false");
  const boxes = within(places()[0] ?? document.body).getAllByRole("button");
  expect(boxes.map((one) => one.textContent)).toEqual([
    "Now",
    "Listen",
    "DeskHere",
    "Think",
    "Archive",
  ]);
  expect(boxes.map((one) => one.getAttribute("aria-disabled"))).toEqual([
    "false",
    "false",
    "true",
    "false",
    "false",
  ]);
  // It is there already.
  fireEvent.click(screen.getByRole("button", { name: /^Desk/ }));
  expect(moved).not.toHaveBeenCalled();
  expect(places()).toHaveLength(1);
});

test.each<[string, () => void]>([
  ["pressing Move again", () => fireEvent.click(moveOf("A"))],
  ["Escape", () => fireEvent.keyDown(document.body, { key: "Escape" })],
  ["pressing elsewhere", () => fireEvent.pointerDown(screen.getByRole("main"))],
])("%s closes the row", (_name, close) => {
  show([account({ threads: [thread({ subject: "A" })] })]);
  fireEvent.click(moveOf("A"));
  fireEvent.pointerDown(screen.getByRole("button", { name: "Now" }));
  expect(places()).toHaveLength(1);
  close();
  expect(places()).toEqual([]);
});

test("Escape puts the focus back on Move", () => {
  show([account({ threads: [thread({ subject: "A" })] })]);
  fireEvent.click(moveOf("A"));
  screen.getByRole("button", { name: "Desk" }).focus();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(document.activeElement).toBe(moveOf("A"));
});

test("a thread is a link to a page of its own", () => {
  show([account({ id: "home", threads: [thread({ id: "abc", subject: "Hello" })] })]);
  const link = screen.getByRole("link", { name: /Hello/ });
  expect(link.getAttribute("href")).toBe("/threads/home/abc");
  expect(within(link).getByText("Hello")).toBeTruthy();
  // The browser has nothing to do for a plain press, and all of it for one that asks for a new tab.
  expect(fireEvent.click(link)).toBe(false);
  expect(opened.mock.calls).toEqual([["/threads/home/abc"]]);
  for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) {
    expect(fireEvent.click(link, { [key]: true })).toBe(true);
  }
  expect(opened).toHaveBeenCalledTimes(1);
});

test("it says what the user asked for that didn't happen", () => {
  show([account({ threads: [thread()] })], {
    problem: { says: "Couldn’t do it", subject: "Hi" },
  });
  expect(screen.getByRole("alert").textContent).toBe("Couldn’t do it: Hi");
});
