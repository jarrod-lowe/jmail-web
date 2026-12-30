import { expect, test } from "vitest";
import { API, LOGIN } from "./fakes";
import { loadSettings } from "./settings";

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const good = { api: API, login: LOGIN };

test("the settings come from the file that the page names, and may have more in them", async () => {
  const asked: string[] = [];
  const settings = await loadSettings(page, async (file) => {
    asked.push(file instanceof Request ? file.url : String(file));
    return Response.json({ ...good, client: "web" });
  });
  expect(asked).toEqual(["/settings.madeup.json"]);
  expect(settings).toEqual(good);
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no login", { api: API }],
  ["an address with a path", { ...good, api: `${API}/v1` }],
  ["a slash at the end", { ...good, api: `${API}/` }],
  ["an address that isn't https", { ...good, api: "http://api.example.com" }],
  ["login pages with no address", { ...good, login: { ...LOGIN, pages: "login" } }],
  ["an issuer with no address", { ...good, login: { ...LOGIN, issuer: "pool" } }],
  ["no client", { ...good, login: { ...LOGIN, clientId: "" } }],
  ["no scopes", { ...good, login: { ...LOGIN, scopes: [] } }],
  ["scopes that aren't texts", { ...good, login: { ...LOGIN, scopes: [1] } }],
])("settings with %s are refused", async (_name, settings) => {
  await expect(loadSettings(page, async () => Response.json(settings))).rejects.toThrow(
    "the settings file is not right",
  );
});

test("a file that isn't there is an error, and so is a page that names none", async () => {
  await expect(loadSettings(page, async () => new Response(null, { status: 404 }))).rejects.toThrow(
    "404",
  );
  const empty = new DOMParser().parseFromString("", "text/html");
  await expect(loadSettings(empty, async () => Response.json(good))).rejects.toThrow("names no");
});
