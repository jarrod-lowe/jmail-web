import { Fragment, useEffect, useId, useRef } from "react";
import type { Account, Thread } from "./core";
import { shortTime } from "./dates";
import { hue, initial, shownName, visible } from "./names";
import { Band, Button } from "./parts";

export function Inbox({
  accounts,
  now,
  refreshing,
  failed,
  onRefresh,
  onLogOut,
}: {
  accounts: Account[];
  /** The times are shown as they are from here. */
  now: Date;
  refreshing: boolean;
  /** The last refresh didn't work, so this is what there was before it. */
  failed: boolean;
  onRefresh: () => void;
  onLogOut: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [only, ...others] = accounts;
  const one = others.length === 0 ? only : undefined;
  const refresh = refreshing ? "Refreshing…" : "Refresh";
  return (
    <>
      <Band>
        <Button onPress={onRefresh} quiet>
          {refresh}
        </Button>
        <Button onPress={onLogOut} quiet>
          Log out
        </Button>
      </Band>
      <main className="inbox">
        <output className="unseen">{refreshing && refresh}</output>
        <h1 ref={heading} tabIndex={-1}>
          Inbox
          {one && <Unread account={one} />}
        </h1>
        {failed && (
          <p className="notice" role="alert">
            Couldn’t refresh. This is the inbox as it was.
          </p>
        )}
        {one ? (
          <Threads account={one} now={now} />
        ) : (
          accounts.map((account) => <Named key={account.id} account={account} now={now} />)
        )}
      </main>
    </>
  );
}

/** One of several accounts, under its name. */
function Named({ account, now }: { account: Account; now: Date }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>
        <bdi>{account.name}</bdi>
        <Unread account={account} />
      </h2>
      <Threads account={account} now={now} />
    </section>
  );
}

function Unread({ account }: { account: Account }) {
  const { unread } = account.totals.inbox;
  return unread > 0 && <small> {unread} unread</small>;
}

function Threads({ account, now }: { account: Account; now: Date }) {
  const { threads, more } = account.inbox;
  return (
    <>
      {threads.length === 0 ? (
        <p className="aside">Your inbox is empty.</p>
      ) : (
        <ul>
          {threads.map((thread) => (
            <Row key={thread.id} thread={thread} now={now} />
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
function Row({ thread, now }: { thread: Thread; now: Date }) {
  const { subject, preview, count, unread, lastAt } = thread;
  const names = thread.people.map(shownName);
  const [first = "Unknown sender"] = names;
  return (
    <li className={unread ? "thread unread" : "thread"}>
      <span className="mark" data-hue={hue(first)} aria-hidden="true">
        {initial(first)}
      </span>
      <div className="who">
        <span className="names">
          {names.length === 0
            ? first
            : names.map((name, place) => (
                // Two people can have the same name, and the order only changes with the thread.
                <Fragment key={place}>
                  {place > 0 && ", "}
                  <bdi>{name}</bdi>
                </Fragment>
              ))}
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
    </li>
  );
}
