import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Account } from "./core";
import { account, thread } from "./fakes";
import { Inbox, keepLeft } from "./inbox";

afterEach(cleanup);

const nothing = () => undefined;
const opened = vi.fn<(path: string) => void>();

function show(
  accounts: Account[],
  state: { refreshing?: boolean; failed?: boolean; updating?: boolean; problem?: string } = {},
) {
  return render(
    <Inbox
      accounts={accounts}
      now={new Date()}
      refreshing={state.refreshing ?? false}
      failed={state.failed ?? false}
      updating={state.updating ?? true}
      problem={state.problem}
      left={keepLeft()}
      onOpen={opened}
      onRefresh={nothing}
      onLogOut={nothing}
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
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Inbox 1 unread");
});

test("nothing unread has no number", () => {
  show([account({ threads: [thread()] })]);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Inbox");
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

test("an empty inbox says so", () => {
  show([account()]);
  expect(screen.getByText("Your inbox is empty.")).toBeTruthy();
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
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Inbox");
  expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual([
    "Home 2 unread",
    "Club",
  ]);
  const home = screen.getByRole("region", { name: "Home 2 unread" });
  expect(within(home).getByText("At home")).toBeTruthy();
});

const statuses = () =>
  screen.getAllByRole("status").flatMap(({ textContent }) => textContent || []);

test("it says when new mail doesn't show by itself, and nothing when it does", () => {
  show([account()]);
  expect(statuses()).toEqual([]);
  cleanup();
  show([account()], { updating: false });
  expect(statuses()).toEqual(["Not updating by itself just now"]);
});

test("a refresh says that it is busy, and that it failed", () => {
  show([account({ threads: [thread()] })], { refreshing: true });
  expect(screen.getByRole("button", { name: "Refreshing…" })).toBeTruthy();
  expect(statuses()).toEqual(["Refreshing…"]);
  cleanup();
  show([account({ threads: [thread()] })], { failed: true });
  expect(screen.getByRole("alert").textContent).toBe(
    "Couldn’t refresh. This is the inbox as it was.",
  );
  expect(rows()).toHaveLength(1);
});

test("a thread is a link to a page of its own", () => {
  show([account({ id: "home", threads: [thread({ id: "abc", subject: "Hello" })] })]);
  const link = screen.getByRole("link");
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
  show([account({ threads: [thread()] })], { problem: "Couldn’t do it." });
  expect(screen.getByRole("alert").textContent).toBe("Couldn’t do it.");
});
