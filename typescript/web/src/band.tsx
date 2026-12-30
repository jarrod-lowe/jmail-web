import { useCallback, useRef, useState } from "react";
import { Icon } from "./icons";
import { type List, SWEEP, TABS, WAITING } from "./lists";
import { Band, Link, useDismiss } from "./parts";

/** The band over the mail: the tabs, and what isn't about one thread. */
export function MailBand({
  list,
  waiting,
  isList,
  unread,
  refreshing,
  updating,
  onGo,
  onRefresh,
  onLogOut,
}: {
  /** The list that shows, or that the open thread is from. */
  list: List;
  /** The part of Waiting that its tab leads to. */
  waiting: List;
  isList: boolean;
  /** How many threads are unread in Sweep. */
  unread: number;
  refreshing: boolean;
  /** What is new shows by itself. */
  updating: boolean;
  onGo: (path: string) => void;
  onRefresh: () => void;
  onLogOut: () => void;
}) {
  const refresh = refreshing ? "Refreshing…" : "Refresh";
  return (
    <Band>
      <nav className="tabs" aria-label="Lists">
        <ul>
          {TABS.map((tab) => {
            const to = tab === WAITING ? waiting : tab.lists[0];
            const current = isList ? "page" : "true";
            return (
              <li key={tab.name} className={tab === WAITING ? "waiting" : undefined}>
                <Link
                  to={to.path}
                  current={tab.lists.includes(list) ? current : undefined}
                  onPress={() => onGo(to.path)}
                >
                  {tab.name}
                  {to === SWEEP && unread > 0 && (
                    <>
                      {" "}
                      <b>
                        {unread}
                        <span className="unseen"> unread</span>
                      </b>
                    </>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="tools">
        {/* It is always there, as a screen reader says only what changes in it. */}
        <p className="alone" aria-live="polite">
          {!updating && "Not updating by itself just now"}
        </p>
        <button type="button" aria-label={refresh} title={refresh} onClick={onRefresh}>
          <Icon name="refresh" />
        </button>
        <Menu onLogOut={onLogOut} />
      </div>
    </Band>
  );
}

function Menu({ onLogOut }: { onLogOut: () => void }) {
  const [isOpen, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(box, isOpen, close);
  return (
    <div
      ref={box}
      onBlur={({ relatedTarget }) => {
        // It lies over the page, so it goes when the focus moves on to something there.
        if (relatedTarget && !box.current?.contains(relatedTarget)) {
          close();
        }
      }}
    >
      <button
        type="button"
        aria-label="Menu"
        title="Menu"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
      >
        <Icon name="menu" />
      </button>
      {isOpen && (
        <div className="menu">
          <button type="button" onClick={onLogOut}>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
