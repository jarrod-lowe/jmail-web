import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { threadPath } from "./address";
import { MailBand } from "./band";
import { keepLeft, ListPage } from "./list";
import { MovedLine, ProblemLine } from "./move";
import { Actions, Band, Button, Subject } from "./parts";
import type { LoggedIn, Session } from "./session";
import { ThreadPage } from "./thread";

export function App({ session }: { session: Session }) {
  const screen = useSyncExternalStore(session.subscribe, session.screen);
  const logIn = () => void session.logIn();
  const logOut = () => void session.logOut();
  const tryAgain = () => void session.open();

  switch (screen.name) {
    case "loading":
      return (
        <main>
          <output>Loading…</output>
        </main>
      );
    case "loggedOut":
      return (
        <Card key={screen.name} title="jmail">
          {screen.message !== undefined && (
            <p className="notice" role="alert">
              {screen.message}
            </p>
          )}
          <Actions>
            <Button onPress={logIn}>Log in</Button>
          </Actions>
        </Card>
      );
    case "loggedIn":
      return <Mail screen={screen} session={session} onLogOut={logOut} />;
    case "unreachable":
      return (
        <Card key={screen.name} title="Can't reach jmail" band>
          <Actions>
            <Button onPress={tryAgain}>Try again</Button>
            {screen.canLogOut && (
              <Button onPress={logOut} quiet>
                Log out
              </Button>
            )}
          </Actions>
        </Card>
      );
    case "noAccount":
      return (
        <Card key={screen.name} title="This login has no jmail account" band>
          <Actions>
            <Button onPress={logOut}>Log out</Button>
          </Actions>
        </Card>
      );
  }
}

/** A list, or the thread that is open. */
function Mail({
  screen,
  session,
  onLogOut,
}: {
  screen: LoggedIn;
  session: Session;
  onLogOut: () => void;
}) {
  const [leftOf] = useState(keepLeft);
  const [notices, setNotices] = useState<HTMLElement | null>(null);
  const { accounts, thread, list, places, moved, problem, refreshing } = screen;
  const left = useMemo(() => leftOf(list.id), [leftOf, list]);
  // A list that is left for another starts from its top again, as only its newest page is kept.
  useLayoutEffect(() => () => left.set({ top: 0 }), [left]);
  const canMoveTo = useMemo(
    () => new Set(places.filter((place) => place.canMoveTo).map(({ id }) => id)),
    [places],
  );
  const refresh = () => {
    void session.refresh();
    if (thread) {
      void session.again();
    }
  };
  const undo = () => {
    if (moved) {
      left.set({ path: threadPath(moved.change.at), wanted: !thread });
    }
    void session.undo();
  };
  const listed = accounts
    .find(({ id }) => id === thread?.account)
    ?.page?.threads.find(({ id }) => id === thread?.thread);
  return (
    <>
      <MailBand
        list={list}
        waiting={screen.waiting}
        isList={!thread}
        counts={accounts.flatMap(({ counts }) => counts)}
        refreshing={refreshing}
        updating={screen.updating}
        onGo={session.go}
        onRefresh={refresh}
        onLogOut={onLogOut}
      />
      {thread ? (
        <ThreadPage
          key={threadPath(thread)}
          open={thread}
          subject={listed?.subject}
          list={list}
          here={screen.here}
          canMoveTo={canMoveTo}
          notices={notices}
          onList={session.goToList}
          onAgain={() => void session.again()}
          onBody={session.body}
          onLinks={session.links}
          onSaw={session.saw}
          onOlder={() => void session.olderMessages()}
          onTrust={session.trust}
          onUnread={() => void session.markUnread()}
          onMove={(place) => void session.moveOpen(place)}
        />
      ) : (
        <ListPage
          key={list.id}
          list={list}
          accounts={accounts}
          now={screen.now}
          refreshing={refreshing}
          failed={screen.failed === list.id}
          canMoveTo={canMoveTo}
          left={left}
          onGo={session.go}
          onMove={(at, one, place) => void session.move(at, one, place)}
          onOlder={(account) => void session.older(account)}
          onAgain={refresh}
        />
      )}
      {/* It is always there, as a screen reader says only what changes in it. */}
      <output className="unseen">
        {refreshing && "Refreshing…"}
        {!refreshing && moved && (
          <>
            {moved.says}: <Subject text={moved.subject} />
          </>
        )}
      </output>
      {/* An open thread puts a notice of its own here, so that none lies over another. */}
      <div className="moved" ref={setNotices}>
        {problem && <ProblemLine problem={problem} onClose={session.dismiss} />}
        {moved && <MovedLine key={moved.nth} moved={moved} onUndo={undo} onEnd={session.forget} />}
      </div>
    </>
  );
}

/** One screen. Its title gets the focus, so that a screen reader says what is new. */
function Card({
  title,
  band = false,
  children,
}: {
  title: string;
  band?: boolean;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <>
      {band && <Band />}
      <main>
        <div className="card">
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {children}
        </div>
      </main>
    </>
  );
}
