import { useId, useLayoutEffect, useRef } from "react";
import { threadPath } from "./address";
import type { Account, Thread } from "./core";
import { shortTime } from "./dates";
import { shownName, visible } from "./names";
import { Band, Button, Link, Listing, Mark } from "./parts";

/** Keeps where the user left the inbox: how far down, and for which thread. */
export interface Left {
  get: () => { top: number; path?: string };
  set: (change: { top?: number; path?: string }) => void;
}

export function keepLeft(): Left {
  let left = { top: 0 };
  return {
    get: () => left,
    set: (change) => {
      left = { ...left, ...change };
    },
  };
}

export function Inbox({
  accounts,
  now,
  refreshing,
  failed,
  updating,
  problem,
  left,
  onOpen,
  onRefresh,
  onLogOut,
}: {
  accounts: Account[];
  /** The times are shown as they are from here. */
  now: Date;
  refreshing: boolean;
  /** The last refresh didn't work, so this is what there was before it. */
  failed: boolean;
  /** New mail shows by itself. */
  updating: boolean;
  /** What the user asked for, and didn't happen. */
  problem: string | undefined;
  left: Left;
  onOpen: (path: string) => void;
  onRefresh: () => void;
  onLogOut: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const { top, path } = left.get();
    const from = path && list.current?.querySelector<HTMLElement>(`a[href="${path}"]`);
    (from || heading.current)?.focus({ preventScroll: true });
    window.scrollTo(0, top);
    const keep = () => {
      left.set({ top: window.scrollY });
    };
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, [left]);
  const open = (path: string) => {
    left.set({ path });
    onOpen(path);
  };
  const [only, ...others] = accounts;
  const one = others.length === 0 ? only : undefined;
  const refresh = refreshing ? "Refreshing…" : "Refresh";
  return (
    <>
      <Band>
        <output className="alone">{!updating && "Not updating by itself just now"}</output>
        <Button onPress={onRefresh} quiet>
          {refresh}
        </Button>
        <Button onPress={onLogOut} quiet>
          Log out
        </Button>
      </Band>
      <main className="page" ref={list}>
        <output className="unseen">{refreshing && refresh}</output>
        <h1 ref={heading} tabIndex={-1}>
          Inbox
          {one && <Unread account={one} />}
        </h1>
        {problem !== undefined && (
          <p className="notice" role="alert">
            {problem}
          </p>
        )}
        {failed && (
          <p className="notice" role="alert">
            Couldn’t refresh. This is the inbox as it was.
          </p>
        )}
        {one ? (
          <Threads account={one} now={now} onOpen={open} />
        ) : (
          accounts.map((account) => (
            <Named key={account.id} account={account} now={now} onOpen={open} />
          ))
        )}
      </main>
    </>
  );
}

interface Listed {
  account: Account;
  now: Date;
  onOpen: (path: string) => void;
}

/** One of several accounts, under its name. */
function Named({ account, now, onOpen }: Listed) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>
        <bdi>{account.name}</bdi>
        <Unread account={account} />
      </h2>
      <Threads account={account} now={now} onOpen={onOpen} />
    </section>
  );
}

function Unread({ account }: { account: Account }) {
  const { unread } = account.totals.inbox;
  return unread > 0 && <small> {unread} unread</small>;
}

function Threads({ account, now, onOpen }: Listed) {
  const { threads, more } = account.inbox;
  return (
    <>
      {threads.length === 0 ? (
        <p className="aside">Your inbox is empty.</p>
      ) : (
        <ul>
          {threads.map((thread) => (
            <Row
              key={thread.id}
              path={threadPath({ account: account.id, thread: thread.id })}
              thread={thread}
              now={now}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
      {more && (
        <p className="aside">These are the newest {threads.length}. Older ones aren’t shown yet.</p>
      )}
    </>
  );
}

/** One thread. All its text comes from outside, so each part is kept to its own direction. */
function Row({
  path,
  thread,
  now,
  onOpen,
}: {
  path: string;
  thread: Thread;
  now: Date;
  onOpen: (path: string) => void;
}) {
  const { subject, preview, count, unread, lastAt } = thread;
  const names = thread.people.map(shownName);
  const [first = "Unknown sender"] = names;
  return (
    <li>
      <Link to={path} className={unread ? "thread unread" : "thread"} onPress={() => onOpen(path)}>
        <Mark name={first} />
        <div className="who">
          <span className="names">
            <Listing texts={names.length === 0 ? [first] : names} />
          </span>
          {count > 1 && (
            <span className="count">
              <span aria-hidden="true">{count}</span>
              <span className="unseen">{count} messages</span>
            </span>
          )}
        </div>
        <time dateTime={lastAt}>{shortTime(lastAt, now)}</time>
        <p className="subject">
          {unread && (
            <>
              <span className="new">New</span>{" "}
            </>
          )}
          {visible(subject) ? <bdi>{subject}</bdi> : "(no subject)"}
        </p>
        {visible(preview) && (
          <p className="preview">
            <bdi>{preview}</bdi>
          </p>
        )}
      </Link>
    </li>
  );
}
