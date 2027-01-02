import {
  Fragment,
  type MouseEvent,
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
} from "react";
import { Icon } from "./icons";
import type { sumOf } from "./lists";
import { hue, initial, visible } from "./names";
import type { Older, Told } from "./session";

/** Above this a tab has no room for the number. */
const MOST = 999;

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
  name,
  children,
}: {
  onPress: () => void;
  quiet?: boolean;
  /** For screen readers, if its words alone don't say what it is for. */
  name?: string;
  children: ReactNode;
}) {
  return (
    <button type="button" className={quiet ? "link" : "btn"} aria-label={name} onClick={onPress}>
      {children}
    </button>
  );
}

/** Buttons that move something up or down in its list. */
export function Ways({
  name,
  isFirst,
  isLast,
  onMove,
}: {
  name: string;
  isFirst: boolean;
  isLast: boolean;
  onMove: (way: "up" | "down", button: HTMLElement) => void;
}) {
  const ways = [
    { way: "up", isEnd: isFirst },
    { way: "down", isEnd: isLast },
  ] as const;
  return ways.map(({ way, isEnd }) => (
    <button
      key={way}
      type="button"
      className={`way ${way}`}
      aria-label={`Move ${way}: ${name}`}
      title={`Move ${way}`}
      // It can still have the focus, which would be nowhere once it is at the end.
      aria-disabled={isEnd}
      onClick={({ currentTarget }) => !isEnd && onMove(way, currentTarget)}
    >
      <Icon name={way} />
    </button>
  ));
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

/** A button with an icon and a word. */
export function Deed({
  icon,
  name,
  opens = false,
  isOn,
  onPress,
  children,
}: {
  icon: string;
  /** For screen readers, if there is no room for all of it. */
  name?: string;
  /** It opens a dialog. */
  opens?: boolean;
  /** Whether it is on, if it can be. Its name has to stay the same then, as a screen reader says which. */
  isOn?: boolean;
  /** Nothing if it can't be done. */
  onPress: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-haspopup={opens ? "dialog" : undefined}
      aria-pressed={isOn}
      aria-disabled={onPress === undefined}
      onClick={onPress}
    >
      <Icon name={icon} />
      <span>{children}</span>
    </button>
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
  current,
  children,
}: {
  to: string;
  onPress: () => void;
  className?: string;
  /** This is the page that shows, or one that is part of it. */
  current?: "page" | "true" | undefined;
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
    <a href={to} className={className} aria-current={current} onClick={press}>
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

/** The mark of what is unseen: an envelope, or the word for a screen reader. */
export function Unseen() {
  return (
    <span className="envelope">
      <Icon name="mail" />
      <span className="spoken">Unseen</span>
    </span>
  );
}

/** How many threads there are. Its colour says whether any is unseen. */
export function HowMany({ count }: { count: ReturnType<typeof sumOf> }) {
  if (!count) {
    return null;
  }
  const [number, ...words] = howMany(count).split(" ");
  return (
    <>
      {" "}
      <b className={count.unseen > 0 ? "some" : undefined}>
        {number}
        <span className="spoken"> {words.join(" ")}</span>
      </b>
    </>
  );
}

export function howMany({ total, unseen }: { total: number; unseen: number }): string {
  const what = total === 1 ? "conversation" : "conversations";
  const some = unseen > 0 ? `, ${unseen} unseen` : "";
  return `${total > MOST ? `${MOST}+` : total} ${what}${some}`;
}

const OLDER = {
  threads: ["Show older", "Getting older ones…", "Couldn’t get older ones."],
  messages: ["Show older messages", "Getting older messages…", "Couldn’t get older messages."],
} as const;

/** A button for what is older. */
export function OlderButton({
  what,
  state,
  onPress,
  ref,
}: {
  what: keyof typeof OLDER;
  state: Older;
  onPress: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const [show, getting, failed] = OLDER[what];
  if (state === "failed") {
    return <Failed what={failed} onAgain={onPress} />;
  }
  return (
    <button
      ref={ref}
      type="button"
      className="link older"
      aria-disabled={state === "loading"}
      onClick={onPress}
    >
      {state === "loading" ? getting : show}
    </button>
  );
}

/** What a thread is about. */
export function Subject({ text }: { text: string }) {
  return visible(text) ? <bdi>{text}</bdi> : "(no subject)";
}

/** Something to tell the user, with the thread that it is about if there is one. */
export function Says({ told: { says, subject } }: { told: Told }) {
  return (
    <>
      {says}
      {subject !== undefined && (
        <>
          : <Subject text={subject} />
        </>
      )}
    </>
  );
}

/** Whether a dialog or the menu lies over the page. */
export const isCovered = () =>
  document.querySelector('dialog[open], header [aria-expanded="true"]') !== null;

/** Closes what a button in `box` opened, on Escape or a press anywhere else. Escape puts the focus on the button. */
export function useDismiss(
  box: RefObject<HTMLElement | null>,
  isOpen: boolean,
  close: () => void,
  /** What opened it, which gets the focus back after Escape. */
  opener = "[aria-expanded]",
): void {
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const press = ({ target }: Event) => {
      if (!(target instanceof Node && box.current?.contains(target))) {
        close();
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        box.current?.querySelector<HTMLElement>(opener)?.focus();
      }
    };
    document.addEventListener("pointerdown", press);
    document.addEventListener("keydown", key);
    // A press inside an email's frame says nothing here, but the page loses the focus.
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("keydown", key);
      window.removeEventListener("blur", close);
    };
  }, [box, isOpen, close, opener]);
}

/** It is always there, as a screen reader says only what changes in it. */
export function Problem({ says }: { says: string | undefined }) {
  return (
    <p className="wrong" role="alert">
      {says}
    </p>
  );
}
