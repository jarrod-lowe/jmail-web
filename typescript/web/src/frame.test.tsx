import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { EmailFrame, type Pictures, settle } from "./frame";

let page: Document | null;
const shown = vi.fn<() => void>();
const failed = vi.fn<() => void>();
const kept = { current: 0 };
const none: Pictures = { links: new Map(), remote: false };

beforeEach(() => {
  kept.current = 0;
  page = new DOMParser().parseFromString('<body id="email"></body>', "text/html");
  vi.spyOn(HTMLIFrameElement.prototype, "contentDocument", "get").mockImplementation(() => page);
  document.documentElement.style.cssText = "--card: #010203; --paper: #040506; --ink: #070809";
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  shown.mockReset();
  failed.mockReset();
  document.documentElement.style.cssText = "";
});

function show(html: string, pictures = none): HTMLIFrameElement {
  render(
    <EmailFrame
      html={html}
      pictures={pictures}
      height={kept}
      title="From someone"
      onShown={shown}
      onFailed={failed}
    />,
  );
  const frame = screen.getByTitle<HTMLIFrameElement>("From someone");
  fireEvent.load(frame);
  return frame;
}

test("the frame is sealed: no scripts, and a file of its own", () => {
  const frame = show("<p>Hi</p>");
  expect(frame.getAttribute("sandbox")).toBe(
    "allow-same-origin allow-popups allow-popups-to-escape-sandbox",
  );
  expect(frame.getAttribute("src")).toBe("/email.html");
  expect(frame.hasAttribute("srcdoc")).toBe(false);
  expect(page?.body.innerHTML).toBe("<p>Hi</p>");
  expect(shown).toHaveBeenCalledTimes(1);
  expect(failed).not.toHaveBeenCalled();
});

test("every link opens in a new tab with no hold on this one", () => {
  show('<a href="https://example.com/" target="_top" rel="opener">Hi</a>');
  const link = page?.querySelector("a");
  expect(link?.getAttribute("target")).toBe("_blank");
  expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
});

const mixed =
  '<img alt="Logo" data-file="a" loading="lazy"><img alt="Gone" data-file="b">' +
  '<img alt="Ferry" data-remote-src="http://example.org/f.png" referrerpolicy="unsafe-url" loading="lazy">' +
  '<img alt="Odd" data-remote-src="ftp://example.org/f.png">';
const links = new Map([["a", "https://files.example.com/a?b=c;d"]]);
const sources = () =>
  [...(page?.querySelectorAll("img, span") ?? [])].map(
    (one) => one.getAttribute("src") ?? one.textContent,
  );
const limits = () =>
  [...(page?.head.querySelectorAll("meta") ?? [])].map((one) => [one.httpEquiv, one.content]);

test("no picture has an address before there are links", () => {
  expect(show(mixed).getAttribute("src")).toBe("/email.html");
  expect(sources()).toEqual(["Logo", "Gone", "Ferry", "Odd"]);
});

test("pictures that came with the email show, and the browser is told to refuse all others", () => {
  const frame = show(mixed, { links, remote: false });
  expect(frame.getAttribute("src")).toBe("/email-pictures.html");
  expect(frame.getAttribute("sandbox")).not.toContain("allow-scripts");
  expect(limits()).toEqual([
    [
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; img-src data: https://files.example.com",
    ],
  ]);
  expect(sources()).toEqual(["https://files.example.com/a?b=c;d", "Gone", "Ferry", "Odd"]);
  expect(page?.querySelector("[loading]")).toBeNull();
});

test("the words for a picture look as the email has them", () => {
  show(
    '<img alt="Ferry" class="m-a" style="color: #112233;" data-remote-src="https://example.org/">',
  );
  expect(page?.body.innerHTML).toBe('<span class="m-a" style="color: #112233;">Ferry</span>');
});

test("the limits are there before the email is", () => {
  let before: string | undefined;
  const root = page;
  const append = root?.head.append.bind(root.head);
  vi.spyOn(root?.head ?? document.head, "append").mockImplementation((...nodes) => {
    before = root?.body.innerHTML;
    append?.(...nodes);
  });
  show(mixed, { links, remote: false });
  expect(before).toBe("");
  expect(page?.querySelectorAll("img")).toHaveLength(1);
});

test("remote pictures show by https when asked for, and aren't told from where", () => {
  const frame = show(mixed, { links, remote: true });
  expect(frame.getAttribute("src")).toBe("/email-pictures.html");
  expect(limits()).toEqual([]);
  expect(sources()).toEqual([
    "https://files.example.com/a?b=c;d",
    "Gone",
    "https://example.org/f.png",
    "Odd",
  ]);
  expect(
    [...(page?.querySelectorAll("img") ?? [])].map((one) => one.getAttribute("referrerpolicy")),
  ).toEqual(Array(2).fill("no-referrer"));
});

test("an email can't change what its frame says of itself", () => {
  const hints = '<link rel="prefetch" as="image" href="https://example.org/a.png">';
  show(`<meta name="referrer" content="unsafe-url">${hints}<p>Hi</p>`, { links, remote: true });
  expect(page?.body.innerHTML).toBe("<p>Hi</p>");
});

test("a frame that takes another's place starts as high as it was", () => {
  kept.current = 640;
  render(
    <EmailFrame
      html="<p>Hi</p>"
      pictures={none}
      height={kept}
      title="From someone"
      onShown={shown}
      onFailed={failed}
    />,
  );
  expect(screen.getByTitle("From someone").style.height).toBe("640px");
});

test("a frame that loads again gets nothing more", () => {
  const frame = show("<p>Hi</p>");
  page = new DOMParser().parseFromString('<body id="email"></body>', "text/html");
  fireEvent.load(frame);
  expect(page.body.innerHTML).toBe("");
});

test.each<[string, () => Document | null]>([
  ["no page", () => null],
  ["another page", () => new DOMParser().parseFromString("<p>Not found</p>", "text/html")],
])("a frame with %s gets nothing, and says so", (_name, given) => {
  page = given();
  show("<p>Secret</p>");
  expect(page?.body.textContent ?? "").not.toContain("Secret");
  expect(failed).toHaveBeenCalledTimes(1);
  expect(shown).not.toHaveBeenCalled();
});

test("an email with no colours has the app's, and one with colours is on paper", () => {
  show("<p>Hi</p>");
  const root = page?.documentElement;
  expect(root?.style.getPropertyValue("background-color")).toBe("#010203");
  expect(root?.style.getPropertyValue("color")).toBe("#070809");
  expect(root?.style.getPropertyValue("color-scheme")).toBe("light dark");
  cleanup();
  show('<p style="color:#112233">Hi</p>');
  expect(root?.style.getPropertyValue("background-color")).toBe("#040506");
  expect(root?.style.getPropertyValue("color-scheme")).toBe("only light");
});

test.each<[string, (height: number) => number, { height: number; chasing: boolean }]>([
  ["a short email", () => 120, { height: 120, chasing: false }],
  ["a long email", () => 5000, { height: 5000, chasing: false }],
  ["one at least as high as the window", (height) => Math.max(300, height), whole(800)],
  ["one that is always higher", (height) => height + 40, { height: 800, chasing: true }],
  ["a long one that is a little higher", (height) => Math.max(3000, height + 40), tall(3000)],
  ["one twice as high", (height) => height * 2, { height: 800, chasing: true }],
  ["one half as high", (height) => height / 2, { height: 800, chasing: true }],
  ["a cover and a long text", (height) => height + 3000, { height: 800, chasing: true }],
])("%s has a height, and never chases it", (_name, needs, height) => {
  expect(settle(needs, 800)).toEqual(height);
});

function whole(height: number) {
  return { height, chasing: false };
}

function tall(height: number) {
  return { height, chasing: true };
}

test("a key that is pressed in the email is heard on the page, until the email goes", () => {
  const frame = show("<p>Hi</p>");
  const heard = vi.fn<(event: KeyboardEvent) => void>((event) => {
    if (event.key === "j") {
      event.preventDefault();
    }
  });
  frame.ownerDocument.body.addEventListener("keydown", heard);
  const body = page?.body;
  if (!body) {
    throw new Error("the frame is empty");
  }
  // False says that the browser is to do nothing more with it.
  expect(fireEvent.keyDown(body, { key: "j", code: "KeyJ", shiftKey: true })).toBe(false);
  expect(fireEvent.keyDown(body, { key: "ArrowDown", code: "ArrowDown" })).toBe(true);
  expect(
    heard.mock.calls.map(([{ key, code, shiftKey, target }]) => [key, code, shiftKey, target]),
  ).toEqual([
    ["j", "KeyJ", true, frame],
    ["ArrowDown", "ArrowDown", false, frame],
  ]);
  cleanup();
  fireEvent.keyDown(body, { key: "j", code: "KeyJ" });
  expect(heard).toHaveBeenCalledTimes(2);
  document.body.removeEventListener("keydown", heard);
});
