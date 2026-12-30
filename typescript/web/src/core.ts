import type { Login } from "./login";

/** This login belongs to nobody who has a jmail account. */
export class NoAccount extends Error {}

const WAIT = 15_000;

/** Asks core who is logged in, and gives their name. */
export async function userName(
  api: string,
  token: Login["token"],
  get: typeof fetch,
): Promise<string> {
  const ask = (access: string) =>
    get(`${api}/v1/startup`, {
      headers: { Authorization: `Bearer ${access}` },
      signal: AbortSignal.timeout(WAIT),
    });
  const access = await token();
  let response = await ask(access);
  if (response.status === 401) {
    response = await ask(await token(access));
  }
  if (response.status === 403) {
    throw new NoAccount();
  }
  if (!response.ok) {
    throw new Error(`core gave a ${response.status}`);
  }
  const startup: unknown = await response.json();
  if (
    typeof startup === "object" &&
    startup !== null &&
    "user" in startup &&
    typeof startup.user === "object" &&
    startup.user !== null &&
    "name" in startup.user &&
    typeof startup.user.name === "string"
  ) {
    return startup.user.name;
  }
  throw new Error("core's answer has no name");
}
