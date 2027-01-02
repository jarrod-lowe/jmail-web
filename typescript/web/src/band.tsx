import { useCallback, useRef, useState } from "react";
import { CONTACTS, rulesPath } from "./address";
import { Icon } from "./icons";
import { type Count, EVERYTHING, type List, sumOf, tabOf, TABS, WAITING } from "./lists";
import { Band, HowMany, Link, useDismiss } from "./parts";

/** The band over the mail: the tabs, and what isn't about one thread. */
export function MailBand({
  list,
  page,
  waiting,
  isList,
  counts,
  refreshing,
  updating,
  hasStartingDot,
  onGo,
  hasKeys,
  onSearch,
  onRefresh,
  onKeys,
  onLogOut,
}: {
  /** The list that shows, or that the open thread is from. Nothing if the page isn't about mail. */
  list: List | undefined;
  /** The address of the page that shows. */
  page: string;
  /** The part of Waiting that its tab leads to. */
  waiting: List;
  isList: boolean;
  /** How many threads the lists have, of every account. */
  counts: Count[];
  refreshing: boolean;
  /** What is new shows by itself. */
  updating: boolean;
  /** There are starting rules to look at. */
  hasStartingDot: boolean;
  /** The keyboard shortcuts are on. */
  hasKeys: boolean;
  onGo: (path: string) => void;
  /** The user wants to type what to search for. */
  onSearch: () => void;
  onRefresh: () => void;
  /** The user wants to see the keyboard shortcuts. */
  onKeys: () => void;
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
                  current={list && tabOf(list) === tab ? current : undefined}
                  onPress={() => onGo(to.path)}
                >
                  {tab.name}
                  {tab !== EVERYTHING && (
                    <HowMany
                      count={sumOf(
                        counts,
                        tab.lists.filter(({ isLater }) => !isLater),
                      )}
                    />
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
        <button type="button" aria-label="Search" title="Search" onClick={onSearch}>
          <Icon name="search" />
        </button>
        <button type="button" aria-label={refresh} title={refresh} onClick={onRefresh}>
          <Icon name="refresh" />
        </button>
        <Menu
          isRules={list === undefined && page !== CONTACTS}
          isContacts={page === CONTACTS}
          hasDot={hasStartingDot}
          hasKeys={hasKeys}
          onGo={onGo}
          onKeys={onKeys}
          onLogOut={onLogOut}
        />
      </div>
    </Band>
  );
}

function Menu({
  isRules,
  isContacts,
  hasDot,
  hasKeys,
  onGo,
  onKeys,
  onLogOut,
}: {
  /** The page of the rules shows. */
  isRules: boolean;
  /** That of the contacts does. */
  isContacts: boolean;
  /** There are starting rules to look at. */
  hasDot: boolean;
  hasKeys: boolean;
  onGo: (path: string) => void;
  onKeys: () => void;
  onLogOut: () => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(box, isOpen, close);
  const why = "with starting rules to look at";
  const name = hasDot ? `Menu ${why}` : "Menu";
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
        aria-label={name}
        title={name}
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
      >
        <Icon name="menu" />
        {hasDot && <span className="dot" />}
      </button>
      {isOpen && (
        <div className="menu">
          <Link
            to={rulesPath()}
            current={isRules ? "page" : undefined}
            onPress={() => {
              close();
              onGo(rulesPath());
            }}
          >
            Rules
            {hasDot && (
              <span className="dot">
                <span className="spoken">{why}</span>
              </span>
            )}
          </Link>
          <Link
            to={CONTACTS}
            current={isContacts ? "page" : undefined}
            onPress={() => {
              close();
              onGo(CONTACTS);
            }}
          >
            Contacts
          </Link>
          {/* Without a keyboard it is of no use, unless they are off: this is the only way to turn them on. */}
          <button
            type="button"
            className={hasKeys ? "keyed" : undefined}
            onClick={() => {
              // The dialog gives the focus back to what has it now, and this goes.
              box.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus();
              close();
              onKeys();
            }}
          >
            Keyboard shortcuts
          </button>
          <button type="button" onClick={onLogOut}>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
