import { expect, test, vi } from "vitest";

const code = import.meta.glob<string>("./**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});
// Vitest gives nothing for CSS, even with ?raw, and rdk has its settings. So this reads the files.
const { readFileSync } =
  await vi.importActual<Record<"readFileSync", (file: string, as: "utf8") => string>>("node:fs");
const folder = new URL(import.meta.url).pathname.replace(/[^/]*$/, "");
const all: Record<string, string> = { ...code };
for (const file of Object.keys(import.meta.glob("./**/*.css"))) {
  all[file] = readFileSync(folder + file, "utf8");
}

const NAMES =
  "aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgray|darkgreen|darkgrey|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|green|greenyellow|grey|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen";
const CODE =
  /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/gi;

/** Finds the colours in a file. A name counts only where a value is: "red" can also be a word. */
function colours(file: string, source: string): string[] {
  const values = file.endsWith(".css")
    ? [...source.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/:([^:;{}]+)(?=[;}])/g)]
    : [...source.matchAll(/["'`]([^"'`\n]*)["'`]/g)].filter(
        ([, text = ""]) => /^[a-z]+$/i.test(text) || /[:;]|\d(?:px|rem|em)\b/.test(text),
      );
  const name = new RegExp(`(?<![\\w-])(?:${NAMES})(?![\\w-])`, "gi");
  return [
    ...(source.match(CODE) ?? []),
    ...values.flatMap(([, value = ""]) => value.match(name) ?? []),
  ];
}

/** The tests aren't, nor are the types made from core's document, which draw nothing. */
const isCode = (file: string) => !/\.test\.tsx?$/.test(file) && file !== "./core-api.ts";

test("only the theme file has colours in it", () => {
  const files = Object.entries(all).filter(([file]) => isCode(file));
  expect(files.map(([file]) => file)).toEqual(
    expect.arrayContaining(["./app.css", "./app.tsx", "./main.tsx", "./theme.css"]),
  );
  // Empty files would pass too.
  expect(files.filter(([, source]) => source.trim() === "")).toEqual([]);
  expect(colours("theme.css", all["./theme.css"] ?? "")).toContain("#35203b");

  const found = files
    .filter(([file]) => file !== "./theme.css")
    .flatMap(([file, source]) => colours(file, source).map((colour) => `${file}: ${colour}`));
  expect(found).toEqual([]);
});

test.each([
  ["a.css", "p { color: #fff }"],
  ["a.css", "p { color: #35203B80; }"],
  ["a.css", "p { color: rgb(1 2 3); }"],
  ["a.css", "p { color: hsla(1, 2%, 3%, 0.4); }"],
  ["a.css", "p { color: oklch(0.4 0.1 20); }"],
  ["a.css", "p { color: light-dark(var(--a), var(--b)); }"],
  ["a.css", "p { color: Red; }"],
  ["a.css", "p { border: 1px solid tomato }"],
  ["a.tsx", '<path fill="red" />'],
  ["a.tsx", '<path fill="#a92817" />'],
  ["a.tsx", 'const shadow = "0 0 1px black";'],
])("the check finds the colour in %s: %s", (file, source) => {
  expect(colours(file, source)).not.toEqual([]);
});

test.each([
  ["a.css", "/* red */ .tan { color: var(--red); background: transparent; }"],
  ["a.css", "a:hover { color: inherit; }"],
  ["a.tsx", '<p className="card">A red letter, for "a tan coat"</p>'],
  ["a.tsx", 'document.querySelector("#app")'],
])("the check finds no colour in %s: %s", (file, source) => {
  expect(colours(file, source)).toEqual([]);
});

test("nothing has a style of its own in the code, which the page's limits would stop", () => {
  const found = Object.entries(all).filter(
    ([file, source]) => isCode(file) && file.endsWith(".tsx") && /\bstyle=/.test(source),
  );
  expect(found).toEqual([]);
});

/** A colour of the theme, as it is in light or in dark. */
function themed(name: string, dark: boolean): string {
  const value = new RegExp(`--${name}: ([^;]+);`).exec(all["./theme.css"] ?? "")?.[1] ?? "";
  const [light = "", other = light] = value.match(/#[\da-f]+/gi) ?? [];
  return dark ? other : light;
}

/** How bright a colour is, from 0 to 1, as WCAG counts it. */
function brightness(colour: string): number {
  const digits =
    colour.slice(1).length === 3 ? colour.slice(1).replace(/./g, "$&$&") : colour.slice(1);
  expect(digits).toMatch(/^[\da-f]{6}$/i);
  const [red = 0, green = 0, blue = 0] = (digits.match(/../g) ?? [])
    .map((part) => Number.parseInt(part, 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
  const [low = 0, high = 0] = [brightness(one), brightness(other)].toSorted((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

/** The least that WCAG asks for: 3 for the shape of something to press, and 4.5 for words. */
test.each([
  ["new-ink", "new", 4.5],
  ["line-edge", "card", 3],
  ["band-ink", "band", 4.5],
  ["undo", "band", 4.5],
  ["star", "card", 3],
  ["star", "page", 3],
  ["ink", "label-fill", 4.5],
  ["new", "card", 4.5],
  ["quiet-ink", "card", 4.5],
  ["edge", "card", 3],
  ["button-ink", "button", 4.5],
])("what matters most can be seen in light and dark: %s on %s", (one, other, least) => {
  for (const dark of [false, true]) {
    expect(contrast(themed(one, dark), themed(other, dark))).toBeGreaterThanOrEqual(least);
  }
});

/** The look, but for what is only for somebody who hasn't asked for less motion. */
function withLessMotion(source: string): string {
  const [before = "", ...parts] = source.split("@media (prefers-reduced-motion: no-preference) {");
  const after = parts.map((part) => {
    let depth = 1;
    let end = 0;
    while (depth > 0 && end < part.length) {
      depth += part[end] === "{" ? 1 : part[end] === "}" ? -1 : 0;
      end += 1;
    }
    return part.slice(end);
  });
  return [before, ...after].join("");
}

test("nothing moves for somebody who asked for less motion", () => {
  const source = (all["./app.css"] ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
  const moves = /\b(?:transition|animation)[\w-]*:|@starting-style|@keyframes/;
  expect(source).toMatch(moves);
  expect(withLessMotion(source)).not.toMatch(moves);
});
