import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Body, Message } from "./core";
import { message, on, thread } from "./fakes";
import { listAt, SWEEP } from "./lists";
import type { OpenThread, Session } from "./session";
import { ThreadPage } from "./thread";

const nothing = () => undefined;
const again = vi.fn<() => void>();
const onBody = vi.fn<Session["body"]>();
const onLinks = vi.fn<Session["links"]>();
const onInSight = vi.fn<Session["cameInSight"]>();
const onOlder = vi.fn<() => void>();
const onTrust = vi.fn<Session["trust"]>();
const onMove = vi.fn<(place: string) => void>();
const canMoveTo = new Set(["now", "listen", "desk", "think", "day", "archive", "trash", "spam"]);
const onMark = vi.fn<(message: Message, seen: boolean) => void>();
const onUnseen = vi.fn<() => void>();
const onFlag = vi.fn<() => void>();
const onLabel = vi.fn<() => void>();
const labels = [
  { id: "lb_house", name: "House" },
  { id: "lb_money", name: "Money" },
];

beforeEach(() => {
  again.mockReset();
  onBody.mockReset();
  onLinks.mockReset();
  onTrust.mockReset();
  onMark.mockReset();
  onUnseen.mockReset();
  onFlag.mockReset();
  onLabel.mockReset();
  onMove.mockReset();
  onOlder.mockReset();
});
afterEach(cleanup);

function showState(
  open: OpenThread,
  subject?: string,
  { path = "/", here = "inbox", has = [] as string[], unseen = [] as string[] } = {},
) {
  const list = listAt(path) ?? SWEEP;
  const now =
    open.state === "shown" ? { ...open.read.thread, place: here, ...on(...has) } : undefined;
  return render(
    <ThreadPage
      open={open}
      subject={subject}
      list={list}
      name={list.name}
      now={now}
      day={undefined}
      unseen={new Set(unseen)}
      labels={labels}
      rules={{ state: "loading" }}
      onGo={nothing}
      canMoveTo={canMoveTo}
      notices={null}
      onFlag={onFlag}
      onLabel={onLabel}
      onList={nothing}
      onAgain={again}
      onBody={onBody}
      onLinks={onLinks}
      onInSight={onInSight}
      onOlder={onOlder}
      onTrust={onTrust}
      onUnseen={onUnseen}
      onMark={onMark}
      onRule={() => undefined}
      onMove={onMove}
    />,
  );
}

/** The newest is first, as core gives them. */
function show(
  messages: Message[],
  {
    more = false,
    subject = "Hello",
    ...at
  }: {
    more?: boolean;
    subject?: string;
    path?: string;
    here?: string;
    has?: string[];
    unseen?: string[];
  } = {},
) {
  const next = more ? { next: "000000000000000-madeup" } : {};
  const read = { thread: thread({ subject }), messages, more, ...next };
  const open = {
    account: "home",
    thread: "abc",
    state: "shown",
    read,
    inSight: read,
    now: new Date(),
    asked: 1,
    marks: new Map(),
  };
  return showState({ ...open, state: "shown" }, undefined, at);
}

const says = (text: string, more: Partial<Body> = {}) => ({
  version: "1",
  body: { text, ...more },
});
const from = (name: string, value = "someone@example.com") => [
  { role: "from" as const, kind: "email", value, name },
];
const cards = () => screen.getAllByRole("article");
const toggles = () =>
  within(screen.getByRole("main"))
    .getAllByRole("button")
    .filter((one) => one.hasAttribute("aria-expanded"));
const opened = () => toggles().map((one) => one.getAttribute("aria-expanded") === "true");
const only = () => cards()[0]?.textContent ?? "";
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

test("the oldest is on top, and the newest and the unseen ones that came with a body are open", () => {
  show([
    message({ participants: from("Newest"), content: says("five") }),
    message({ participants: from("Not here"), seen: false, content: { version: "1" } }),
    message({ participants: from("Unseen"), seen: false, content: says("three") }),
    message({ participants: from("Mine"), seen: false, direction: "out", content: says("two") }),
    message({ participants: from("Oldest"), content: says("one") }),
  ]);
  expect(cards().map((one) => one.querySelector(".names")?.textContent)).toEqual([
    "Oldest",
    "You",
    "Unseen",
    "Not here",
    "Newest",
  ]);
  expect(opened()).toEqual([false, false, true, false, true]);
  expect(screen.queryByText("one")).toBeNull();
  expect(screen.getByText("three")).toBeTruthy();
  expect(onBody).not.toHaveBeenCalled();
});

test("a message opens and closes, and is fetched only the first time", async () => {
  onBody.mockResolvedValue({ text: "From long ago" });
  const old = message({ participants: from("Oldest"), content: { version: "1" } });
  show([message(), old]);
  expect(within(cards()[0] ?? document.body).queryByText("someone@example.com")).toBeNull();
  await press(/^Oldest/);
  expect(onBody.mock.calls).toEqual([["home", old]]);
  expect(screen.getByText("From long ago")).toBeTruthy();
  await press(/^Oldest/);
  expect(screen.queryByText("From long ago")).toBeNull();
  await press(/^Oldest/);
  expect(screen.getByText("From long ago")).toBeTruthy();
  expect(onBody).toHaveBeenCalledTimes(1);
});

test("a newest message with its body left out is fetched by itself, and can be tried again", async () => {
  onBody.mockRejectedValueOnce(new Error("no network")).mockResolvedValue({ text: "At last" });
  await act(async () => {
    show([message({ content: { version: "1", leftOut: true } })]);
  });
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get this message.");
  await press("Try again");
  expect(screen.getByText("At last")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a suspect message says nothing before the user asks, and keeps its warning", async () => {
  onBody.mockResolvedValue({ text: "Pay now" });
  const { container } = show([
    message({
      suspect: true,
      senderVerified: "no",
      content: { version: "1", leftOut: true },
      files: [{ id: "a", role: "attachment", mediaType: "a/b", size: 1, name: "bill.pdf" }],
    }),
  ]);
  expect(container.textContent).toContain(
    "This may be spam or a forgery. Don’t trust who it says it is from, or its links or files.",
  );
  expect(container.textContent).toContain("someone@example.com");
  expect(container.textContent).not.toContain("bill.pdf");
  expect(container.textContent).not.toContain("couldn’t confirm");
  expect(onBody).not.toHaveBeenCalled();
  await press("Show it anyway");
  expect(screen.getByText("Pay now")).toBeTruthy();
  expect(container.textContent).toContain("This may be spam or a forgery.");
  expect(screen.queryByRole("button", { name: "Show it anyway" })).toBeNull();
});

test("a suspect message that came with its body doesn't have it in the page, nor asks for links", async () => {
  onLinks.mockResolvedValue(["https://files.example.com/a"]);
  const html = '<p>Pay now</p><img data-file="a"><img data-remote-src="https://example.org/a.png">';
  const { container } = show([message({ suspect: true, content: says("Pay now", { html }) })]);
  expect(container.innerHTML).not.toContain("Pay now");
  expect(container.querySelector("iframe")).toBeNull();
  expect(screen.queryByRole("button", { name: "Show pictures" })).toBeNull();
  expect(onLinks).not.toHaveBeenCalled();
  await press("Show it anyway");
  expect(onLinks).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Show pictures" })).toBeTruthy();
});

test.each([
  ["in", "yes", false],
  ["in", "no", true],
  ["in", "unknown", true],
  ["out", "unknown", false],
] as const)("%s, sender verified: %s", (direction, senderVerified, warned) => {
  show([message({ direction, senderVerified })]);
  expect(only().includes("We couldn’t confirm that this address sent it.")).toBe(warned);
  expect(opened()).toEqual([true]);
});

const to = (...values: string[]) => [
  ...from("Someone"),
  ...values.map((value) => ({ role: "to" as const, kind: "email", value })),
];

test.each<[string, Partial<Message>, string]>([
  ["you", { participants: to("Sam@example.com"), participantCount: 2 }, "to you"],
  [
    "you, by a list",
    { participants: to("list@example.com"), participantCount: 2 },
    "to you, list@example.com",
  ],
  [
    "you and others",
    { participants: to("a@b.c", "sam@example.com"), participantCount: 3 },
    "to you, a@b.c",
  ],
  [
    "very many",
    { participants: to("1@b.c", "2@b.c", "3@b.c", "4@b.c", "5@b.c"), participantCount: 206 },
    "to you, 1@b.c, 2@b.c, 3@b.c and 202 more",
  ],
  [
    "somebody else",
    { participants: to("a@b.c"), participantCount: 2, deliveredTo: [], direction: "out" },
    "to a@b.c",
  ],
])("it says who a message went to: %s", (_name, changes, expected) => {
  show([message(changes)]);
  const lines = [...document.querySelectorAll(".addresses p")].map((one) => one.textContent);
  expect(lines).toEqual(["someone@example.com", expected]);
});

const file = (
  role: "raw" | "attachment" | "inline" | "body",
  name?: string,
  mediaType = "a/b",
) => ({
  id: "a",
  role,
  mediaType,
  size: 1,
  ...(name === undefined ? {} : { name }),
});

test.each<[string, Partial<Message>, string]>([
  ["nothing", { files: [file("raw"), file("inline", "logo.png")] }, ""],
  ["a cut", { truncated: true }, "This message is too long to show in full."],
  [
    "a cut body",
    { content: says("Hi", { cut: true }) },
    "This message is too long to show in full.",
  ],
  [
    "HTML that is only in a file",
    { files: [file("body", undefined, "text/html")] },
    "This message is too long to show in full.",
  ],
  ["a loss", { lossy: true }, "Some of this message couldn’t be read."],
])("it says what isn't there: %s", (_name, changes, expected) => {
  show([message({ fileCount: changes.files?.length ?? 0, ...changes })]);
  expect(document.querySelector(".notes")?.textContent).toBe(expected);
});

test("what a message says is only text", () => {
  const evil = '<img src=x onerror="alert(1)">\u202E';
  const { container } = show(
    [
      message({
        participants: [...from(evil, evil), { role: "to", kind: "email", value: evil }],
        files: [file("attachment", evil)],
        content: says(evil),
      }),
    ],
    { subject: evil },
  );
  expect(container.querySelectorAll("img")).toHaveLength(0);
  const inBdi = [...container.querySelectorAll("bdi")].filter((one) => one.textContent === evil);
  // The subject, the name, the address, who it went to, the text and the file.
  expect(inBdi).toHaveLength(6);
});

test("nothing to say, says so", () => {
  show([message({ content: says(" ") })], { subject: "" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("(no subject)");
  expect(screen.getByText("This message has no text.")).toBeTruthy();
});

test("HTML is in a frame, and the text shows if the frame isn't right", () => {
  show([message({ participants: from("Moana"), content: says("Kia ora", { html: "<b>Hi</b>" }) })]);
  const frame = screen.getByTitle<HTMLIFrameElement>("Message from Moana");
  expect(screen.queryByText("Kia ora")).toBeNull();
  vi.spyOn(frame, "contentDocument", "get").mockReturnValue(null);
  fireEvent.load(frame);
  expect(screen.getByText("Kia ora")).toBeTruthy();
  expect(screen.queryByTitle("Message from Moana")).toBeNull();
});

test("it says when there are older messages", () => {
  show([message(), message()], { more: true });
  fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
  expect(onOlder).toHaveBeenCalledTimes(1);
  cleanup();
  show([message()]);
  expect(screen.queryByRole("button", { name: /older/ })).toBeNull();
});

const at = { account: "home", thread: "abc" };

test("until the thread is there, it says so under the subject that the list had", () => {
  showState({ ...at, state: "loading" }, "Hello");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hello");
  expect(document.activeElement).toBe(screen.getByRole("heading"));
  expect(screen.getByRole("status").textContent).toBe("Loading…");
  expect(screen.getByRole("link", { name: "Sweep" }).getAttribute("href")).toBe("/");
});

test("a thread that is gone, or didn't come, says so", async () => {
  showState({ ...at, state: "gone" });
  expect(screen.getByRole("alert").textContent).toBe("This conversation isn’t there any more.");
  cleanup();
  showState({ ...at, state: "failed" });
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get this conversation.");
  await press("Try again");
  expect(again).toHaveBeenCalledTimes(1);
});

test("Mark unseen is there once a message that came in shows", async () => {
  showState({ ...at, state: "loading" });
  expect(screen.queryByRole("button", { name: "Mark unseen" })).toBeNull();
  cleanup();
  show([message({ direction: "out" }), message()]);
  // The message that came in is folded, so it has no button of its own.
  await press("Mark unseen");
  expect(onUnseen).toHaveBeenCalledTimes(1);
  cleanup();
  show([message({ direction: "out" })]);
  expect(screen.queryByRole("button", { name: "Mark unseen" })).toBeNull();
});

test("it says which suspect message the user chose to see", async () => {
  const suspect = message({ suspect: true });
  show([suspect, message({ suspect: true })]);
  expect(onTrust).not.toHaveBeenCalled();
  await press("Show it anyway");
  expect(onTrust.mock.calls).toEqual([[suspect]]);
});

test("an unseen message says so in its heading, and its button is the way back", async () => {
  const [one, other] = [message(), message({ participants: from("Other") })];
  show([one, other], { unseen: [one.id] });
  const [second, first] = screen.getAllByRole("article");
  expect(toggles().map((toggle) => within(toggle).queryByText("Unseen") !== null)).toEqual([
    false,
    true,
  ]);
  expect(first?.className).toBe("message unseen");
  expect(first?.querySelector("h2 .envelope svg")).toBeTruthy();
  expect(second?.className).toBe("message");
  await press("Mark seen");
  expect(onMark.mock.calls).toEqual([[one, true]]);
  await act(async () => fireEvent.click(toggles()[0] ?? document.body));
  const mine = within(second ?? document.body).getByRole("button", { name: "Mark unseen" });
  await act(async () => fireEvent.click(mine));
  expect(onMark.mock.calls[1]).toEqual([other, false]);
});

const names = (group: "Move to" | "This conversation") =>
  within(screen.getByRole("group", { name: group }))
    .getAllByRole("button")
    .map((one) => one.textContent);

test("the places are at the bottom, and what else can be done is beside the link back", async () => {
  show([message()], { here: "desk", path: "/waiting/desk" });
  expect(screen.getByRole("link").textContent).toContain("Desk");
  expect(screen.getByRole("link").getAttribute("href")).toBe("/waiting/desk");
  expect(names("Move to")).toEqual(["Now", "Listen", "DeskHere", "Think", "A day", "Archive"]);
  expect(names("This conversation")).toEqual(["Unseen", "Flag", "Label", "Trash", "Spam"]);
  // They are one row, which stays in sight, and the title isn't in it.
  const row = screen.getByRole("group", { name: "This conversation" }).parentElement;
  expect(row?.className).toBe("keep");
  expect(row?.contains(screen.getByRole("link"))).toBe(true);
  expect(within(row ?? document.body).queryByRole("heading")).toBeNull();
  await press(/^Desk/);
  await press("Think");
  await press("Spam");
  expect(onMove.mock.calls).toEqual([["think"], ["spam"]]);
});

test.each([
  ["trash", "Spam"],
  ["spam", "Trash"],
])("a thread in %s is offered only %s", (here, other) => {
  show([message({ direction: "out" })], { here });
  expect(names("This conversation")).toEqual(["Flag", "Label", other]);
});

test("the flag of a thread is on its button, and its labels are under its title", async () => {
  show([message()], { has: ["lb_money", "flagged", "lb_deleted"] });
  const flag = screen.getByRole("button", { name: "Flagged" });
  expect(flag.getAttribute("aria-pressed")).toBe("true");
  expect(flag.textContent).toBe("Flagged");
  const list = screen.getByRole("list", { name: "Labels" });
  expect(
    within(list)
      .getAllByRole("listitem")
      .map((one) => one.textContent),
  ).toEqual(["Money"]);
  await press("Flagged");
  expect(onFlag).toHaveBeenCalledOnce();
  await press("Label");
  expect(onLabel).toHaveBeenCalledOnce();
});

test("a thread with no flag can be given one", () => {
  show([message()]);
  const flag = screen.getByRole("button", { name: "Flagged" });
  expect(flag.getAttribute("aria-pressed")).toBe("false");
  expect(flag.textContent).toBe("Flag");
  expect(screen.queryByRole("list", { name: "Labels" })).toBeNull();
});

test("there is nothing to move until the thread is there", () => {
  showState({ account: "home", thread: "abc", state: "loading" }, "Hello");
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryAllByRole("group")).toEqual([]);
});
