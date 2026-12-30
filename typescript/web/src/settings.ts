import type { LiveSettings } from "./live";
import type { LoginSettings } from "./login";

export interface Settings {
  /** The address of core's API, with no path. */
  api: string;
  login: LoginSettings;
  live: LiveSettings;
}

const WAIT = 15_000;

/** Gets the settings file that the page names, and stops if it isn't what the app needs. */
export async function loadSettings(page: Document, get: typeof fetch): Promise<Settings> {
  const file = page.querySelector<HTMLMetaElement>('meta[name="settings"]')?.content;
  if (!file) {
    throw new Error("the page names no settings file");
  }
  const response = await get(file, { signal: AbortSignal.timeout(WAIT) });
  if (!response.ok) {
    throw new Error(`the settings file gave a ${response.status}`);
  }
  return checked(await response.json());
}

function checked(value: unknown): Settings {
  const all = fields(value, "settings");
  const login = fields(all["login"], "login");
  const live = fields(all["live"], "live");
  return {
    api: origin(all["api"], "api"),
    login: {
      issuer: address(login["issuer"], "login.issuer"),
      pages: origin(login["pages"], "login.pages"),
      clientId: text(login["clientId"], "login.clientId"),
      scopes: texts(login["scopes"], "login.scopes"),
    },
    live: {
      url: address(live["url"], "live.url", "wss:"),
      host: host(live["host"], "live.host"),
    },
  };
}

function wrong(name: string): Error {
  return new Error(`the settings file is not right: ${name}`);
}

function fields(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw wrong(name);
  }
  return { ...value };
}

function text(value: unknown, name: string): string {
  if (typeof value !== "string" || value === "") {
    throw wrong(name);
  }
  return value;
}

function texts(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw wrong(name);
  }
  return value.map((one: unknown) => text(one, name));
}

function address(value: unknown, name: string, protocol = "https:"): string {
  const given = text(value, name);
  if (!URL.canParse(given) || new URL(given).protocol !== protocol) {
    throw wrong(name);
  }
  return given;
}

/** The name of a server, with nothing before or after it. */
function host(value: unknown, name: string): string {
  const given = text(value, name);
  if (!URL.canParse(`https://${given}`) || new URL(`https://${given}`).hostname !== given) {
    throw wrong(name);
  }
  return given;
}

/** An address with no path and no slash at the end, as paths are added to it. */
function origin(value: unknown, name: string): string {
  const given = address(value, name);
  if (new URL(given).origin !== given) {
    throw wrong(name);
  }
  return given;
}
