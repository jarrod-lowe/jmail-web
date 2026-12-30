import { expect, test } from "vitest";
import { show } from "./app";
import page from "../index.html?raw";

test("the placeholder says what this is, and that there is nothing yet", () => {
  const root = document.createElement("main");
  show(root);
  expect(root.querySelector("h1")?.textContent).toBe("jmail");
  expect(root.querySelector("p")?.textContent).toBe("Nothing here yet.");
});

test("the page has its name, and asks search engines to stay away", () => {
  const parsed = new DOMParser().parseFromString(page, "text/html");
  expect(parsed.title).toBe("jmail");
  expect(parsed.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex");
});
