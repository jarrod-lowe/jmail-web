import { expect, test } from "vitest";
import { kind, opens, size } from "./file";

const file = (mediaType: string, name?: string) => ({
  id: "a",
  role: "attachment" as const,
  mediaType,
  size: 1,
  ...(name === undefined ? {} : { name }),
});

test.each<[string, string | undefined, string]>([
  ["application/pdf", "timetable.pdf", "PDF"],
  ["application/octet-stream", "prices.XLSX", "XLSX"],
  ["application/octet-stream", "song.mp3 ", "MP3"],
  ["application/octet-stream", "old.7z", "7Z"],
  // How the name ends, and not how it looks.
  ["application/octet-stream", "bill\u202Efdp.exe", "EXE"],
  ["application/pdf", "Report 2026.12", "PDF"],
  ["image/jpeg", undefined, "JPEG"],
  ["image/svg+xml", undefined, "SVG"],
  ["TEXT/PLAIN", "notes", "TXT"],
  ["message/rfc822", undefined, "EML"],
  ["application/octet-stream", "notes", "File"],
  ["application/vnd.ms-excel", "a.verylongending", "File"],
  ["", "", "File"],
])("a file of type %s with the name %s is %s", (mediaType, name, expected) => {
  expect(kind(file(mediaType, name))).toBe(expected);
});

test.each([
  [0, "0 KB"],
  [1, "1 KB"],
  [18_000, "18 KB"],
  [240_100, "241 KB"],
  [999_000, "999 KB"],
  [999_001, "1 MB"],
  [2_440_000, "2.4 MB"],
  [9_960_000, "10 MB"],
  [31_400_000, "31 MB"],
])("%i bytes are %s", (bytes, expected) => {
  expect(size(bytes)).toBe(expected);
});

test.each([
  ["application/pdf", true],
  ["Image/PNG", true],
  ["image/jpeg", true],
  ["image/gif", true],
  ["image/webp", true],
  ["image/svg+xml", false],
  ["text/html", false],
  ["application/octet-stream", false],
])("whether a browser opens %s: %s", (mediaType, expected) => {
  // The name says nothing of it, as core goes by the type.
  expect(opens(file(mediaType, "a.pdf"))).toBe(expected);
});
