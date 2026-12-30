import { expect, test } from "vitest";
import page from "../index.html?raw";

// The simulated page would try to load the styles, and complain that it can't.
const parsed = new DOMParser().parseFromString(
  page.replaceAll('rel="stylesheet"', ""),
  "text/html",
);
const meta = (selector: string) =>
  parsed.querySelector(`meta[${selector}]`)?.getAttribute("content");

test("the page has its name, asks search engines to stay away, and names the settings", () => {
  expect(parsed.title).toBe("jmail");
  expect(meta('name="robots"')).toBe("noindex");
  expect(meta('name="settings"')).toBe("{{settings_file}}");
});

test("the page may load only its own files, and connect only to core and the login pages", () => {
  expect(meta('http-equiv="Content-Security-Policy"')?.split("; ")).toEqual([
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    "connect-src 'self' {{settings.api}} {{settings.login.pages}}",
    "base-uri 'none'",
    "form-action 'none'",
  ]);
});

test("the page has no script or style in itself, which those limits would stop", () => {
  expect([...parsed.querySelectorAll("script")].map((script) => script.textContent)).toEqual([""]);
  expect(parsed.querySelectorAll("style, [style]")).toHaveLength(0);
});
