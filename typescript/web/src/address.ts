/** A thread's page has an address of its own, with only IDs in it, as the browser keeps a history of them. */
export interface ThreadAddress {
  account: string;
  thread: string;
}

export function threadPath({ account, thread }: ThreadAddress): string {
  return `/threads/${account}/${thread}`;
}

/** The thread at a path, or nothing if it is any other page. */
export function threadAt(path: string): ThreadAddress | undefined {
  const [, account, thread] = /^\/threads\/([a-z0-9]+)\/([a-z0-9]+)$/.exec(path) ?? [];
  return account !== undefined && thread !== undefined ? { account, thread } : undefined;
}

/** The page of the contacts. Which of them is open is in no address, as the browser keeps a history of them. */
export const CONTACTS = "/contacts";

/** A rule of an account. */
export interface RuleAddress {
  account: string;
  rule: string;
}

/** The page of the rules, which can open at one of them. */
export interface RulesAddress {
  at?: RuleAddress;
  /** The thread that it was opened from, to go back to. */
  from?: ThreadAddress;
}

export function rulesPath({ at }: RulesAddress = {}): string {
  return at ? `/rules/${at.account}/${at.rule}` : "/rules";
}

/** Stands for the rule that the user is making, which has no ID yet. */
const NEW = "+";
export const newRulePath = (account: string): string => rulesPath({ at: { account, rule: NEW } });
export const isNewRule = ({ rule }: RuleAddress): boolean => rule === NEW;

/** The page of the rules that a path is for, or nothing if it is any other page. */
export function rulesAt(path: string): RulesAddress | undefined {
  if (path === "/rules") {
    return {};
  }
  const [, account, rule] = /^\/rules\/([a-z0-9]+)\/([a-z][a-z0-9_-]*|\+)$/.exec(path) ?? [];
  return account !== undefined && rule !== undefined ? { at: { account, rule } } : undefined;
}
