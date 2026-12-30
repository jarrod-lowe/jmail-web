import { expect, test, vi } from "vitest";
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

test("the page may load only its own files, and connect only to core, its live updates and the login pages", () => {
  expect(meta('http-equiv="Content-Security-Policy"')?.split("; ")).toEqual([
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    "frame-src 'self'",
    "connect-src 'self' {{settings.api}} {{settings.login.pages}} {{settings.live.url}}",
    "base-uri 'none'",
    "form-action 'none'",
  ]);
});

test("the page has no script or style in itself, which those limits would stop", () => {
  expect([...parsed.querySelectorAll("script")].map((script) => script.textContent)).toEqual([""]);
  expect(parsed.querySelectorAll("style, [style]")).toHaveLength(0);
});

const { readFileSync } =
  await vi.importActual<Record<"readFileSync", (file: string, as: "utf8") => string>>("node:fs");
const shared = `${new URL(import.meta.url).pathname.replace(/src\/[^/]*$/, "")}public/`;
const sealed = readFileSync(`${shared}email.html`, "utf8");
const frame = new DOMParser().parseFromString(sealed, "text/html");

test("the frame of an email may load nothing, and opens links in a new tab that isn't told from where", () => {
  const inFrame = (selector: string) => frame.querySelector(`meta[${selector}]`);
  expect(
    inFrame('http-equiv="Content-Security-Policy"')?.getAttribute("content")?.split("; "),
  ).toEqual([
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    "img-src data:",
    "base-uri 'none'",
    "form-action 'none'",
  ]);
  expect(inFrame('name="referrer"')?.getAttribute("content")).toBe("no-referrer");
  expect(frame.querySelector("base")?.getAttribute("target")).toBe("_blank");
  expect(frame.doctype?.name).toBe("html");
  // Without it the app would measure an email without its margins, and cut it off.
  expect(frame.querySelector("style")?.textContent).toContain("display: flow-root;");
  expect(frame.querySelectorAll("script, link, [src], [href]")).toHaveLength(0);
});

test("the frame for an email with pictures is the same, but for the pictures", () => {
  expect(readFileSync(`${shared}email-pictures.html`, "utf8")).toBe(
    sealed.replace("; img-src data:; ", "; img-src https: data:; "),
  );
  expect(sealed).toContain("; img-src data:; ");
});
