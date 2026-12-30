import {
  type Ref,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Body, Message } from "./core";
import { fullTime, shortTime } from "./dates";
import { traits } from "./email";
import { EmailFrame } from "./frame";
import { type List, QUIET } from "./lists";
import { Boxes } from "./move";
import { shownName, visible } from "./names";
import { Actions, Button, Failed, Link, Listing, Mark, Subject } from "./parts";
import type { OpenThread, Session } from "./session";

const MOST_PEOPLE = 3;
const MOST_FILES = 10;

export function ThreadPage({
  open,
  subject,
  list,
  here,
  canMoveTo,
  onList,
  onAgain,
  onBody,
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

/** The oldest is on top. The page starts at the first one that is open. */
function Messages({
  account,
  read: { messages, more },
  now,
  onBody,
  onTrust,
}: {
  account: string;
  read: Extract<OpenThread, { state: "shown" }>["read"];
  now: Date;
  onBody: Session["body"];
  onTrust: Session["trust"];
}) {
  const [newest] = messages;
  const isOpen = (message: Message) =>
    message === newest ||
    (message.direction === "in" && !message.read && message.content.body !== undefined);
  const list = messages.toReversed();
  const start = list.findIndex(isOpen);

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
  return (
    <>
      {more && (
        <p className="aside">
          These are the newest {messages.length}. Older ones aren’t shown yet.
        </p>
      )}
      {list.map((message, place) => (
        <Card
          key={message.id}
          // With nothing above it, the page stays at its top.
          ref={place === start && place > 0 ? first : null}
          account={account}
          message={message}
          now={now}
          startsOpen={isOpen(message)}
          onBody={onBody}
          onTrust={onTrust}
          onShown={settle}
        />
      ))}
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
  onTrust,
  onShown,
}: {
  ref: Ref<HTMLElement>;
  account: string;
  message: Message;
  now: Date;
  startsOpen: boolean;
  onBody: Session["body"];
  onTrust: Session["trust"];
  onShown: () => void;
}) {
  const [open, setOpen] = useState(startsOpen);
  const [trusted, setTrusted] = useState(!message.suspect);
  // Here, so that a message that is closed and opened again has it.
  const [body, setBody] = useState(message.content.body);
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
                or its links.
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
                <Says body={body} title={`Message from ${name}`} onShown={onShown} />
              ) : (
                <Fetch account={account} message={message} onBody={onBody} onGot={setBody} />
              )}
              <Notes message={message} body={body} />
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
  title,
  onShown,
}: {
  body: Body;
  title: string;
  onShown: () => void;
}) {
  const [sealed, setSealed] = useState(Boolean(html));
  useLayoutEffect(() => {
    if (!sealed) {
      onShown();
    }
  }, [sealed, onShown]);
  if (html && sealed) {
    return (
      <EmailFrame html={html} title={title} onShown={onShown} onFailed={() => setSealed(false)} />
    );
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
  const { files, fileCount, truncated, lossy } = message;
  const html = body?.html;
  const pictures = useMemo(() => Boolean(html) && traits(html ?? "").pictures, [html]);
  const long =
    truncated || body?.cut || (body && !html && files.some(({ role }) => role === "body"));
  const names = files
    .filter(({ role }) => role === "attachment")
    .map(({ name }) => (name !== undefined && visible(name) ? name : "a file with no name"));
  return (
    <div className="quiet notes">
      {long && <p>This message is too long to show in full.</p>}
      {lossy && <p>Some of this message couldn’t be read.</p>}
      {pictures && <p>Pictures aren’t shown yet.</p>}
      {names.length > 0 && (
        <p>
          {/* Core lists no more than 100 files. */}
          {names.length}
          {fileCount > files.length && " or more"} {names.length === 1 ? "file" : "files"}:{" "}
          <Listing texts={names.slice(0, MOST_FILES)} more={names.length - MOST_FILES} />. Files
          can’t be opened yet.
        </p>
      )}
    </div>
  );
}
