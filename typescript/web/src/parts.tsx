import { Fragment, type MouseEvent, type ReactNode } from "react";
import { hue, initial } from "./names";

/** The band at the top of the page, with the app's name, and perhaps buttons. */
export function Band({ children }: { children?: ReactNode }) {
  return (
    <header>
      <div className="bar">
        <div className="brand">jmail</div>
        {children}
      </div>
    </header>
  );
}

export function Button({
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

/** Says that something didn't come, with a way to ask again. */
export function Failed({ what, onAgain }: { what: string; onAgain: () => void }) {
  return (
    <div className="notice" role="alert">
      <p>{what}</p>
      <Button onPress={onAgain} quiet>
        Try again
      </Button>
    </div>
  );
}

/** A row of buttons. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="actions">{children}</div>;
}

/** A link to a page of the app. The browser opens it by itself if the user wants it in a new tab. */
export function Link({
  to,
  onPress,
  className,
  children,
}: {
  to: string;
  onPress: () => void;
  className: string;
  children: ReactNode;
}) {
  const press = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onPress();
  };
  return (
    <a href={to} className={className} onClick={press}>
      {children}
    </a>
  );
}

/** The round mark of somebody, with the start of their name. */
export function Mark({ name }: { name: string }) {
  return (
    <span className="mark" data-hue={hue(name)} aria-hidden="true">
      {initial(name)}
    </span>
  );
}

/** Texts from outside, each kept to its own direction, and how many more there are. */
export function Listing({ texts, more = 0 }: { texts: string[]; more?: number }) {
  return (
    <>
      {texts.map((text, place) => (
        // Two can be the same, and the order only changes with what they are from.
        <Fragment key={place}>
          {place > 0 && ", "}
          <bdi>{text}</bdi>
        </Fragment>
      ))}
      {more > 0 && ` and ${more} more`}
    </>
  );
}
