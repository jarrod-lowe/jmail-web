import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Message } from "./core";
import { message } from "./fakes";
import { Files, type GetLinks } from "./files";

const LINK = "https://files.example.com/a";
const getLinks = vi.fn<GetLinks>();
const saved = vi.fn<(link: string) => void>();

const nothing = () => undefined;
const tab = () => ({
  opener: window as unknown,
  close: vi.fn<() => void>(),
  location: { replace: vi.fn<(to: string) => void>() },
});
const open = vi.fn<(address: string, target: string) => ReturnType<typeof tab> | null>();
/** The browser lets a tab open. */
function allow() {
  const opened = tab();
  open.mockReturnValue(opened);
  return opened;
}

beforeEach(() => {
  getLinks.mockReset().mockResolvedValue([LINK]);
  saved.mockReset();
  open.mockReset().mockReturnValue(null);
  vi.stubGlobal("open", open);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(
    this: HTMLAnchorElement,
  ) {
    saved(this.href);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const file = (
  id: string,
  name?: string,
  mediaType = "application/octet-stream",
  size = 18_000,
) => ({
  id,
  role: "attachment" as const,
  mediaType,
  size,
  ...(name === undefined ? {} : { name }),
});
const pdf = file("a", "timetable.pdf", "Application/PDF", 240_000);
const sheet = file("b", "prices.xlsx");

function show(files: Message["files"], fileCount = files.length) {
  return render(<Files message={message({ files, fileCount })} getLinks={getLinks} />);
}
const rows = () => screen.getAllByRole("button").map((one) => one.textContent);
const press = (name: RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const problem = () => screen.queryByRole("alert")?.textContent;

test("each attached file has a row, with its name, type and size", () => {
  show([
    { ...file("raw", "raw"), role: "raw" },
    pdf,
    { ...file("logo", "logo.png"), role: "inline" },
    sheet,
    file("c"),
    file("d", "\u202E "),
  ]);
  expect(screen.getByRole("list", { name: "Files" })).toBeTruthy();
  expect(rows()).toEqual([
    "timetable.pdf PDF, 240 KB",
    "prices.xlsx XLSX, 18 KB",
    "A file with no name File, 18 KB",
    "A file with no name File, 18 KB",
  ]);
  expect(screen.getByText("prices.xlsx").tagName).toBe("BDI");
  expect(getLinks).not.toHaveBeenCalled();
});

test("a message with no attached files has no list", () => {
  const { container } = show([{ ...file("raw"), role: "raw" }]);
  expect(container.innerHTML).toBe("");
});

test("it says when there are more files than core lists", () => {
  show([pdf], 101);
  expect(screen.getByText("This message has more files than are listed here.")).toBeTruthy();
});

test("a PDF opens in a tab that the press opened, with no hold on the app", async () => {
  const opened = allow();
  let give: (links: string[]) => void = nothing;
  getLinks.mockReturnValue(
    new Promise((done) => {
      give = done;
    }),
  );
  show([pdf]);
  // Not waited for: a browser lets a tab open only during the press.
  fireEvent.click(screen.getByRole("button"));
  expect(open.mock.calls).toEqual([["", "_blank"]]);
  expect(opened.opener).toBeNull();
  expect(rows()).toEqual(["timetable.pdf Loading…"]);
  await press(/timetable/);
  expect(getLinks.mock.calls).toEqual([[["a"]]]);
  expect(open).toHaveBeenCalledTimes(1);
  await act(async () => give([LINK]));
  expect(opened.location.replace.mock.calls).toEqual([[LINK]]);
  expect(opened.close).not.toHaveBeenCalled();
  expect(rows()).toEqual(["timetable.pdf PDF, 240 KB"]);
  // A link soon ends.
  await press(/timetable/);
  expect(getLinks).toHaveBeenCalledTimes(2);
  expect(saved).not.toHaveBeenCalled();
});

test("any other file is saved, with no tab", async () => {
  show([sheet]);
  await press(/prices/);
  expect(getLinks.mock.calls).toEqual([[["b"]]]);
  expect(saved.mock.calls).toEqual([[LINK]]);
  expect(open).not.toHaveBeenCalled();
});

test("a second press before the page is drawn again does nothing", async () => {
  show([sheet]);
  await act(async () => {
    const row = screen.getByRole("button");
    row.click();
    row.click();
  });
  expect(getLinks).toHaveBeenCalledTimes(1);
});

test("a browser that stops the tab is told of, and core isn't asked", async () => {
  show([pdf]);
  await press(/timetable/);
  expect(problem()).toBe(
    "Your browser stopped the new tab. Let this site open them, and press the file again.",
  );
  expect(getLinks).not.toHaveBeenCalled();
});

test("a link that doesn't come closes the tab, and another press tries again", async () => {
  const opened = allow();
  getLinks.mockRejectedValueOnce(new Error("no network"));
  show([pdf, sheet]);
  await press(/timetable/);
  expect(opened.close).toHaveBeenCalledTimes(1);
  expect(opened.location.replace).not.toHaveBeenCalled();
  expect(problem()).toBe("Couldn’t get this file. Press it to try again.");
  expect(screen.getByRole("alert").closest("li")?.textContent).toContain("timetable.pdf");
  const next = allow();
  await press(/timetable/);
  expect(problem()).toBeUndefined();
  expect(next.location.replace).toHaveBeenCalledWith(LINK);
});

test("a file that is gone says so", async () => {
  const opened = allow();
  getLinks.mockResolvedValue([undefined]);
  show([pdf]);
  await press(/timetable/);
  expect(opened.close).toHaveBeenCalledTimes(1);
  expect(problem()).toBe("This file isn’t there any more.");
});
