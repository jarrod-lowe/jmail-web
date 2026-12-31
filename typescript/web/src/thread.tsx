import { type Ref, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Body, Message } from "./core";
import { fullTime, shortTime } from "./dates";
import { Files, type GetLinks } from "./files";
import { type List, QUIET } from "./lists";
import { Boxes } from "./move";
import { shownName, visible } from "./names";
import { Actions, Button, Failed, Link, Listing, Mark, OlderButton, Subject } from "./parts";
import { Email } from "./pictures";
import type { Older, OpenThread, Session } from "./session";

const MOST_PEOPLE = 3;

export function ThreadPage({
  open,
  subject,
  list,
  here,
  canMoveTo,
  onList,
  onAgain,
  onBody,
  onLinks,
  onSaw,
  onOlder,
  onTrust,
  onUnread,
  onMove,
}: {
  open: OpenThread;
  /** What the list says that it is about, to show until core has given the thread. */
  subject: string | undefined;
  /** The list to go back to. */
  list: List;
  /** The place that it is in, once core has given it. */
  here: string | undefined;
  /** The places that core can move a thread to. */
  canMoveTo: ReadonlySet<string>;
  onList: () => void;
  onAgain: () => void;
  onBody: Session["body"];
  onLinks: Session["links"];
  onSaw: Session["saw"];
  /** The user wants older messages. */
  onOlder: () => void;
  onTrust: Session["trust"];
  onUnread: () => void;
  onMove: (place: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // As it was at first. A newer list must not put a heading, and the focus, where there was none.
  const [listed] = useState(subject);
  const title = open.state === "shown" ? open.read.thread.subject : listed;
  const known = title !== undefined;
  useLayoutEffect(() => {
    // Newer browsers return a promise, which React would take for what cleans up.
    window.scrollTo(0, 0);
  }, []);
  useLayoutEffect(() => {
    if (known) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [known]);
  return (
    <>
      <main className="page reading">
        <Link to={list.path} className="link back" onPress={onList}>
          <span aria-hidden="true">‹&nbsp;</span>
          {list.name}
        </Link>
        {known && (
          <h1 ref={heading} tabIndex={-1}>
            <Subject text={title} />
          </h1>
        )}
        {open.state === "loading" && <output>Loading…</output>}
        {open.state === "gone" && <p role="alert">This conversation isn’t there any more.</p>}
        {open.state === "failed" && (
          <Failed what="Couldn’t get this conversation." onAgain={onAgain} />
        )}
        {open.state === "shown" && (
          <>
            <Actions>
              {/* Core marks the newest message that came in, so without one there is nothing to mark. */}
              {open.read.messages.some(({ direction }) => direction === "in") && (
                <Button onPress={onUnread} quiet>
                  Mark unread
                </Button>
              )}
              {QUIET.filter(({ id }) => id !== here && canMoveTo.has(id)).map(({ id, name }) => (
                <Button key={id} onPress={() => onMove(id)} quiet>
                  {name}
                </Button>
              ))}
            </Actions>
            <Messages
              account={open.account}
              read={open.read}
              now={open.now}
              onBody={onBody}
              onLinks={onLinks}
              onSaw={onSaw}
              older={open.older}
              onOlder={onOlder}
              onTrust={onTrust}
            />
          </>
        )}
      </main>
      {open.state === "shown" && (
        <div className="foot">
          <Boxes here={here} canMoveTo={canMoveTo} onMove={onMove} />
        </div>
      )}
    </>
  );
}

const stay = () => undefined;
/** How much of a new message's first line has to be in sight before it counts as seen. */
const LEGIBLE = 0.9;

/**
 * The oldest is on top, and the page starts at the first one that is open. What comes in later is added at the bottom,
 * and never moves the page. Older ones come above, and what was at the top stays where it was on the screen.
 */
function Messages({
  account,
  read: { messages, next },
  now,
  onBody,
  onLinks,
  onSaw,
  older,
  onOlder,
  onTrust,
}: {
  account: string;
  read: Extract<OpenThread, { state: "shown" }>["read"];
  now: Date;
  onBody: Session["body"];
  onLinks: Session["links"];
  onSaw: Session["saw"];
  older: Older;
  onOlder: () => void;
  onTrust: Session["trust"];
}) {
  const [newest] = messages;
  const isOpen = (message: Message) =>
    message === newest ||
    (message.direction === "in" && !message.read && message.content.body !== undefined);
  const list = messages.toReversed();
  // As it was at first.
  const [start] = useState(() => list.findIndex(isOpen));
  const [count] = useState(messages.length);
  const [oldest] = useState(messages.at(-1)?.id);
  /** How many older ones came above those. */
  const above = list.findIndex(({ id }) => id === oldest);
  const isNew = messages.length - above > count;

  const first = useRef<HTMLElement>(null);
  const top = useRef(0);
  // Again when an email has got its height, as the page may have been too short to go far enough. It stops once
  // the user has scrolled.
  const settle = useCallback(() => {
    if (Math.abs(window.scrollY - top.current) <= 1) {
      first.current?.scrollIntoView();
      top.current = window.scrollY;
    }
  }, []);
  useLayoutEffect(settle, [settle]);

  const last = useRef<HTMLElement>(null);
  useEffect(() => {
    const heading = last.current?.querySelector("h2");
    if (!isNew || !newest || !heading) {
      return undefined;
    }
    // The row of places covers the bottom of the page. Above the top counts, as the End key can go past the heading.
    const { scrollPaddingBottom } = getComputedStyle(document.documentElement);
    const covered = Number.parseFloat(scrollPaddingBottom) || 0;
    const watcher = new IntersectionObserver(
      (seen) => {
        // The first word of it comes whatever part is in sight.
        if (seen.some(({ intersectionRatio }) => intersectionRatio >= LEGIBLE)) {
          onSaw(newest);
        }
      },
      { rootMargin: `9999999px 0px -${covered}px 0px`, threshold: LEGIBLE },
    );
    // Nothing is in sight in a tab that nobody can see. Watching again says at once whether it is by now.
    const watch = () => {
      watcher.disconnect();
      if (document.visibilityState === "visible") {
        watcher.observe(heading);
      }
    };
    watch();
    document.addEventListener("visibilitychange", watch);
    return () => {
      document.removeEventListener("visibilitychange", watch);
      watcher.disconnect();
    };
  }, [isNew, newest, onSaw]);

  const box = useRef<HTMLDivElement>(null);
  /** The message at the top, and how far down the page that was. */
  const highest = useRef<{ id: string; top: number }>(undefined);
  const topmost = messages.at(-1)?.id;
  useLayoutEffect(() => {
    const cards = [...(box.current?.children ?? [])];
    const topOf = (id: string | undefined) => {
      const card = cards[list.findIndex((one) => one.id === id)];
      return card ? card.getBoundingClientRect().top + window.scrollY : 0;
    };
    const was = highest.current;
    if (was && was.id !== topmost) {
      window.scrollBy(0, topOf(was.id) - was.top);
      // The button had the focus, and is gone after the last of them.
      if (next === undefined && document.activeElement === document.body) {
        cards[0]?.querySelector("button")?.focus({ preventScroll: true });
      }
    }
    highest.current = topmost === undefined ? undefined : { id: topmost, top: topOf(topmost) };
  });
  const cardRef = (at: number) => {
    const place = at - above;
    if (place >= count && at === list.length - 1) {
      return last;
    }
    // With nothing above it, the page stays at its top.
    return place === start && place > 0 ? first : null;
  };
  return (
    <>
      {next !== undefined && <OlderButton what="messages" state={older} onPress={onOlder} />}
      <div className="messages" ref={box}>
        {list.map((message, place) => (
          <Card
            key={message.id}
            ref={cardRef(place)}
            account={account}
            message={message}
            now={now}
            startsOpen={isOpen(message)}
            onBody={onBody}
            onLinks={onLinks}
            onTrust={onTrust}
            onShown={isNew || above > 0 ? stay : settle}
          />
        ))}
      </div>
    </>
  );
}

function Card({
  ref,
  account,
  message,
  now,
  startsOpen,
  onBody,
  onLinks,
  onTrust,
  onShown,
}: {
  ref: Ref<HTMLElement>;
  account: string;
  message: Message;
  now: Date;
  startsOpen: boolean;
  onBody: Session["body"];
  onLinks: Session["links"];
  onTrust: Session["trust"];
  onShown: () => void;
}) {
  const [open, setOpen] = useState(startsOpen);
  const [trusted, setTrusted] = useState(!message.suspect);
  // These two are here, so that a message that is closed and opened again has them.
  const [body, setBody] = useState(message.content.body);
  const [remote, setRemote] = useState(false);
  const getLinks: GetLinks = useCallback(
    (files) => onLinks(account, message.id, files),
    [onLinks, account, message.id],
  );
  const trust = () => {
    setTrusted(true);
    onTrust(message);
  };
  const id = useId();
  const senders = message.participants.filter(({ role }) => role === "from");
  const names = senders.map(shownName);
  const name = message.direction === "out" ? "You" : (names[0] ?? "Unknown sender");
  return (
    <article className="message" ref={ref} aria-labelledby={id}>
      <Mark name={name} />
      <h2>
        <button type="button" id={id} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="names">
            <Listing texts={message.direction === "out" || names.length === 0 ? [name] : names} />
          </span>
          <time dateTime={message.sortAt}>
            {(open ? fullTime : shortTime)(message.sortAt, now)}
          </time>
        </button>
      </h2>
      {open && (
        <>
          <Addresses message={message} from={senders.map(({ value }) => value)} />
          {message.suspect && (
            <div className="notice">
              <p>
                <strong>This may be spam or a forgery.</strong> Don’t trust who it says it is from,
                or its links or files.
              </p>
              {!trusted && (
                <Button onPress={trust} quiet>
                  Show it anyway
                </Button>
              )}
            </div>
          )}
          {trusted && (
            <>
              {body ? (
                <Says
                  body={body}
                  title={`Message from ${name}`}
                  remote={remote}
                  onRemote={() => setRemote(true)}
                  getLinks={getLinks}
                  onShown={onShown}
                />
              ) : (
                <Fetch account={account} message={message} onBody={onBody} onGot={setBody} />
              )}
              <Notes message={message} body={body} />
              <Files message={message} getLinks={getLinks} />
            </>
          )}
        </>
      )}
    </article>
  );
}

/** Whose address it is from, and who it went to. */
function Addresses({ message, from }: { message: Message; from: string[] }) {
  const { participants, participantCount, deliveredTo } = message;
  const own = new Set(deliveredTo.map((address) => address.toLowerCase()));
  const to = participants.filter(({ role }) => role !== "from");
  const others = to.map(({ value }) => value).filter((value) => !own.has(value.toLowerCase()));
  const shown = [...(own.size > 0 ? ["you"] : []), ...others.slice(0, MOST_PEOPLE)];
  // Core gives no more than 100 participants, and says how many there are.
  const more = participantCount - participants.length + others.slice(MOST_PEOPLE).length;
  return (
    <div className="addresses">
      {from.length > 0 && (
        <p>
          <Listing texts={from} />
        </p>
      )}
      {shown.length > 0 && (
        <p>
          to <Listing texts={shown} more={more} />
        </p>
      )}
      {message.direction === "in" && message.senderVerified !== "yes" && !message.suspect && (
        <p className="unsure">We couldn’t confirm that this address sent it.</p>
      )}
    </div>
  );
}

/** Gets what a message says, as soon as it shows. */
function Fetch({
  account,
  message,
  onBody,
  onGot,
}: {
  account: string;
  message: Message;
  onBody: Session["body"];
  onGot: (body: Body) => void;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed) {
      return undefined;
    }
    let wanted = true;
    onBody(account, message).then(
      (body) => wanted && onGot(body),
      () => wanted && setFailed(true),
    );
    return () => {
      wanted = false;
    };
  }, [account, message, onBody, onGot, failed]);
  return failed ? (
    <Failed what="Couldn’t get this message." onAgain={() => setFailed(false)} />
  ) : (
    <output>Loading…</output>
  );
}

function Says({
  body: { text, html },
  onShown,
  ...email
}: {
  body: Body;
  title: string;
  remote: boolean;
  onRemote: () => void;
  getLinks: GetLinks;
  onShown: () => void;
}) {
  const [sealed, setSealed] = useState(Boolean(html));
  useLayoutEffect(() => {
    if (!sealed) {
      onShown();
    }
  }, [sealed, onShown]);
  if (html && sealed) {
    return <Email {...email} html={html} onShown={onShown} onFailed={() => setSealed(false)} />;
  }
  return visible(text) ? (
    <p className="text">
      <bdi>{text}</bdi>
    </p>
  ) : (
    <p className="quiet">This message has no text.</p>
  );
}

/** What the user should know that isn't there. */
function Notes({ message, body }: { message: Message; body: Body | undefined }) {
  const { files, truncated, lossy } = message;
  const long =
    truncated || body?.cut || (body && !body.html && files.some(({ role }) => role === "body"));
  return (
    <div className="quiet notes">
      {long && <p>This message is too long to show in full.</p>}
      {lossy && <p>Some of this message couldn’t be read.</p>}
    </div>
  );
}
