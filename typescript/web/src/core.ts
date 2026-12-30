import type { components } from "./core-api";
import type { Login } from "./login";

export type Account = components["schemas"]["Account"];
export type Thread = components["schemas"]["ListedThread"];
export type Person = components["schemas"]["Person"];

/** This login belongs to nobody who has a jmail account. */
export class NoAccount extends Error {}

const WAIT = 15_000;

/** Asks core for the accounts of whoever is logged in, each with its inbox. */
export async function startup(
  api: string,
  token: Login["token"],
  get: typeof fetch,
): Promise<Account[]> {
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
  const { accounts } = fields(await response.json());
  if (!Array.isArray(accounts) || !accounts.every(isAccount)) {
    throw new Error("core's answer isn't as its document says");
  }
  if (accounts.length === 0) {
    throw new NoAccount();
  }
  return accounts;
}

// These look only at what the app shows, so that a wrong answer is an error here, and not a page
// that breaks.

function isAccount(value: unknown): value is Account {
  const { id, name, totals, inbox } = fields(value);
  const { threads, more } = fields(inbox);
  return (
    typeof id === "string" &&
    typeof name === "string" &&
    typeof fields(fields(totals)["inbox"])["unread"] === "number" &&
    typeof more === "boolean" &&
    Array.isArray(threads) &&
    threads.every(isThread)
  );
}

function isThread(value: unknown): value is Thread {
  const { id, subject, people, preview, unread, lastAt, count } = fields(value);
  return (
    typeof id === "string" &&
    typeof subject === "string" &&
    typeof preview === "string" &&
    typeof unread === "boolean" &&
    typeof lastAt === "string" &&
    !Number.isNaN(Date.parse(lastAt)) &&
    typeof count === "number" &&
    Array.isArray(people) &&
    people.every(isPerson)
  );
}

function isPerson(value: unknown): value is Person {
  const { value: address, name } = fields(value);
  return typeof address === "string" && (name === undefined || typeof name === "string");
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}
