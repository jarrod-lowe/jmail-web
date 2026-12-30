import { type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";
import type { Session } from "./session";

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
      return (
        <Card key={screen.name} title={screen.user} band>
          <Actions>
            <Button onPress={logOut}>Log out</Button>
          </Actions>
        </Card>
      );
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
      {band && (
        <header>
          <div className="brand">jmail</div>
        </header>
      )}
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

function Actions({ children }: { children: ReactNode }) {
  return <div className="actions">{children}</div>;
}

function Button({
  onPress,
  quiet = false,
  children,
}: {
  onPress: () => void;
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <button type="button" className={quiet ? "link" : "btn"} onClick={onPress}>
      {children}
    </button>
  );
}
