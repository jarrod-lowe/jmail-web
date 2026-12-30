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
