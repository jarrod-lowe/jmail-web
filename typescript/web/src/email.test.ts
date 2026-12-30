import { expect, test } from "vitest";
import { remoteAddress, traits } from "./email";

const sheet = (css: string) =>
  `<div><div><style>@scope{${css}}</style><div class="mail-body">Hi</div></div></div>`;
const styled = (style: string) => `<div style="overflow:auto"><div style="${style}">Hi</div></div>`;

test.each<[string, string]>([
  ["a text colour", styled("color:rgb(1,2,3)")],
  ["a background, after something else", styled("margin:0;background-color: #ffeeff")],
  // jmail-email writes "background" as "background-color", but another type may not.
  ["a background in short", styled("background:#ffeeff")],
  ["a sheet with a background in short", sheet(".m-a{background: #ffeeff;}")],
  ["a colour of old", '<table bgcolor="#ffeeff"><tr><td>Hi</table>'],
  ["a font's colour", '<font color="#112233">Hi</font>'],
  ["a sheet with a colour", sheet(".m-a{color:#112233;}")],
  ["a sheet for light only", sheet("@media (prefers-color-scheme:light){p{color:#112233;}}")],
])("%s is for paper", (_name, html) => {
  expect(traits(html).paper).toBe(true);
});

test.each<[string, string]>([
  ["no style", "<p>What color: is it?</p>"],
  ["a line beside a quote", styled("border-left:1px solid #cccccc;border-color:#ccc")],
  ["the colour of what is around it", styled("color:inherit;background-color: transparent")],
  ["no background", styled("background:none")],
  ["a dark version", sheet("p{color:#112233;}@media (prefers-color-scheme: dark){p{color:#eee;}}")],
])("%s takes the app's colours", (_name, html) => {
  expect(traits(html).paper).toBe(false);
});

test("it says which files are pictures in it, each once", () => {
  const html =
    '<img data-file="b"><img data-file="a"><img data-file="b"><p data-file="c">data-file</p>';
  expect(traits(html).attached).toEqual(["b", "a"]);
  expect(traits('<img src="data:image/png;base64,AA"><img alt="a">').attached).toEqual([]);
});

const remote = (address: string) => {
  const picture = document.createElement("img");
  picture.setAttribute("data-remote-src", address);
  return picture;
};

test.each<[string, string | undefined]>([
  ["https://example.com/a.png?b=c", "https://example.com/a.png?b=c"],
  ["http://example.com/a.png", "https://example.com/a.png"],
  ["ftp://example.com/a.png", undefined],
  ["javascript:alert(1)", undefined],
  ["data:image/png;base64,AA", undefined],
  ["/v1/startup", undefined],
  ["", undefined],
])("a remote picture at %s", (address, expected) => {
  expect(remoteAddress(remote(address))).toBe(expected);
  expect(traits(remote(address).outerHTML).remote).toBe(expected !== undefined);
  expect(traits('<img data-file="a">').remote).toBe(false);
});
