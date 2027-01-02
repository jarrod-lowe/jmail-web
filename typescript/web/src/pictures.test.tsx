import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { message, thread } from "./fakes";
import type { Session } from "./session";
import { SWEEP } from "./lists";
import { ThreadPage } from "./thread";

const nothing = () => undefined;
const onLinks = vi.fn<Session["links"]>();
const onBody = vi.fn<Session["body"]>();
const LOGO = "https://files.example.com/logo";
const ATTACHED = '<p>Hi</p><img alt="Logo" data-file="logo">';
const REMOTE = '<img alt="Ferry" data-remote-src="http://example.org/ferry.png">';

let page: Document;

beforeEach(() => {
  onLinks.mockReset().mockResolvedValue([LOGO]);
  vi.spyOn(HTMLIFrameElement.prototype, "contentDocument", "get").mockImplementation(() => page);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const later = () => act(async () => undefined);
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const frame = () => screen.getByTitle<HTMLIFrameElement>("Message from Someone");
const ask = () => screen.queryByRole("button", { name: "Show pictures" });

/** What the frame shows once it has loaded: its file, and the addresses of its pictures. */
function shown() {
  page = new DOMParser().parseFromString('<body id="email"></body>', "text/html");
  fireEvent.load(frame());
  return [
    frame().getAttribute("src"),
    ...[...page.querySelectorAll("img, span")].map(
      (one) => one.getAttribute("src") ?? one.textContent,
    ),
  ];
}

async function show(html: string, id = "one") {
  const messages = [message({ id, content: { version: "1", body: { text: "Hi", html } } })];
  const read = { thread: thread(), messages, more: false };
  render(
    <ThreadPage
      open={{
        account: "home",
        thread: "abc",
        state: "shown",
        read,
        inSight: read,
        now: new Date(),
        asked: 0,
        marks: new Map(),
      }}
      subject={undefined}
      list={SWEEP}
      name={SWEEP.name}
      now={read.thread}
      day={undefined}
      unseen={new Set()}
      labels={[]}
      rules={{ state: "loading" }}
      onGo={nothing}
      onFlag={nothing}
      onLabel={nothing}
      canMoveTo={new Set()}
      notices={null}
      onList={nothing}
      onAgain={nothing}
      onBody={onBody}
      onLinks={onLinks}
      onInSight={nothing}
      onOlder={nothing}
      onTrust={nothing}
      onUnseen={nothing}
      onMark={nothing}
      onRule={nothing}
      onMove={nothing}
    />,
  );
  await later();
}

test("an email with no pictures asks core for nothing, and has no button", async () => {
  await show('<p>Hi</p><img src="data:image/gif;base64,AA" alt="Dot">');
  expect(shown()[0]).toBe("/email.html");
  expect(onLinks).not.toHaveBeenCalled();
  expect(ask()).toBeNull();
});

test("the text shows before the links are there, and then the attached pictures by themselves", async () => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 640));
  let give: (links: string[]) => void = nothing;
  onLinks.mockReturnValue(
    new Promise((done) => {
      give = done;
    }),
  );
  await show(ATTACHED);
  expect(onLinks.mock.calls).toEqual([["home", "one", ["logo"]]]);
  expect(shown()).toEqual(["/email.html", "Logo"]);
  const before = frame();
  expect(before.style.height).toBe("640px");
  await act(async () => give([LOGO]));
  // Another frame, as another address in the same one would be a step for the Back button.
  expect(frame()).not.toBe(before);
  // Before it has loaded, so that the page doesn't jump.
  expect(frame().style.height).toBe("640px");
  // It takes the place of the other at once.
  expect([before, frame()].map(({ classList }) => classList.contains("again"))).toEqual([
    false,
    true,
  ]);
  expect(shown()).toEqual(["/email-pictures.html", LOGO]);
  expect(page.head.querySelector("meta")?.content).toContain(
    "img-src data: https://files.example.com",
  );
  expect(ask()).toBeNull();
});

test("a file that is gone leaves the words for its picture", async () => {
  onLinks.mockResolvedValue([undefined]);
  await show(ATTACHED);
  expect(shown()).toEqual(["/email.html", "Logo"]);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("without links the email can still be read, and they can be asked for again", async () => {
  onLinks.mockRejectedValueOnce(new Error("no network"));
  await show(ATTACHED);
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get this email’s pictures.");
  expect(shown()).toEqual(["/email.html", "Logo"]);
  await press("Try again");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(shown()).toEqual(["/email-pictures.html", LOGO]);
});

test("remote pictures wait until the user asks, and stay when the message is opened again", async () => {
  await show(REMOTE);
  expect(shown()).toEqual(["/email.html", "Ferry"]);
  expect(screen.getByText("Showing pictures tells the sender you opened this.")).toBeTruthy();
  await press("Show pictures");
  expect(ask()).toBeNull();
  expect(screen.queryByText(/tells the sender/)).toBeNull();
  expect(shown()).toEqual(["/email-pictures.html", "https://example.org/ferry.png"]);
  expect(page.head.querySelector("meta")).toBeNull();
  await press(/^Someone/);
  await press(/^Someone/);
  expect(ask()).toBeNull();
  expect(shown()).toEqual(["/email-pictures.html", "https://example.org/ferry.png"]);
  expect(onLinks).not.toHaveBeenCalled();
});

test("another thread begins with its remote pictures not shown", async () => {
  await show(REMOTE);
  await press("Show pictures");
  cleanup();
  await show(REMOTE);
  expect(ask()).toBeTruthy();
});

test("with both kinds, the attached ones show first, and get new links when the user asks", async () => {
  await show(ATTACHED + REMOTE);
  expect(shown()).toEqual(["/email-pictures.html", LOGO, "Ferry"]);
  expect(page.head.querySelector("meta")).toBeTruthy();
  onLinks.mockResolvedValue([`${LOGO}?new`]);
  await press("Show pictures");
  expect(onLinks).toHaveBeenCalledTimes(2);
  expect(shown()).toEqual(["/email-pictures.html", `${LOGO}?new`, "https://example.org/ferry.png"]);
  expect(page.head.querySelector("meta")).toBeNull();
});

test("remote pictures show without the links too", async () => {
  onLinks.mockRejectedValue(new Error("no network"));
  await show(ATTACHED + REMOTE);
  await press("Show pictures");
  expect(onLinks).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("alert").textContent).toContain("Couldn’t get this email’s pictures.");
  expect(shown()).toEqual(["/email-pictures.html", "Logo", "https://example.org/ferry.png"]);
});

test("a remote picture that isn't on the web has no button", async () => {
  await show('<img alt="Odd" data-remote-src="ftp://example.org/a.png">');
  expect(ask()).toBeNull();
});
