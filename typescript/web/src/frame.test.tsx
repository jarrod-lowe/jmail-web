import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { EmailFrame, settle } from "./frame";

let page: Document | null;
const shown = vi.fn<() => void>();
const failed = vi.fn<() => void>();

beforeEach(() => {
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

function show(html: string): HTMLIFrameElement {
  render(<EmailFrame html={html} title="From someone" onShown={shown} onFailed={failed} />);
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
