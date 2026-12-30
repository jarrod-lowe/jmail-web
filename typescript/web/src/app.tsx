import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { threadPath } from "./address";
import { Inbox, keepLeft } from "./inbox";
import { Actions, Band, Button } from "./parts";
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

/** The inbox, or the thread that is open. */
function Mail({
  screen,
  session,
  onLogOut,
}: {
  screen: LoggedIn;
  session: Session;
  onLogOut: () => void;
}) {
  const [left] = useState(keepLeft);
  const { accounts, thread } = screen;
  if (!thread) {
    return (
      <Inbox
        accounts={accounts}
        now={screen.now}
        refreshing={screen.refreshing}
        failed={screen.failed}
        updating={screen.updating}
        problem={screen.problem}
        left={left}
        onOpen={session.go}
        onRefresh={() => void session.refresh()}
        onLogOut={onLogOut}
      />
    );
  }
  const listed = accounts
    .find(({ id }) => id === thread.account)
    ?.inbox.threads.find(({ id }) => id === thread.thread);
  return (
    <ThreadPage
      key={threadPath(thread)}
      open={thread}
      subject={listed?.subject}
      onInbox={session.goToInbox}
      onAgain={() => void session.again()}
      onBody={session.body}
      onTrust={session.trust}
      onUnread={() => void session.markUnread()}
      onLogOut={onLogOut}
    />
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
