import {
  Fragment,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { contactOf } from "./contacts";
import type { Body, Contact, Message, Person, Thread } from "./core";
import { fullTime, shortTime } from "./dates";
import { Files, type GetLinks } from "./files";
import { Icon } from "./icons";
import { Chip } from "./label";
import { isFlagged, labelsOn, type OwnLabel } from "./labels";
import { type PageDeeds, stepTo } from "./keys";
import { DAY, type List, QUIET } from "./lists";
import { Boxes, LineButton } from "./move";
import { shownName, visible } from "./names";
import { Button, Deed, Failed, Link, Listing, Mark, OlderButton, Subject, Unseen } from "./parts";
import { Email } from "./pictures";
import type { RulesSeen } from "./rules";
import type { Older, OpenThread, Session } from "./session";
import type { Side } from "./smooth";
import { Above, DoneByRules } from "./which";

const MOST_PEOPLE = 3;

type ShownThread = Extract<OpenThread, { state: "shown" }>;

/** The user wants a message to be seen, or unseen. */
type OnMark = (message: Message, seen: boolean) => void;

/** What can be done with whoever sent a message, once the contacts of the account are known. */
export interface Senders {
  contacts: Contact[];
  /** The label of whoever is blocked, if the account has it. */
  blocked: OwnLabel | undefined;
  onBlock: (sender: Person) => void;
  /** The contact is the sender's, or that of their whole domain. */
  onUnblock: (contact: Contact, sender: Person, label: OwnLabel) => void;
  /** The user wants to see the contact that somebody has, or to add one. */
  onContact: (sender: Person) => void;
}

export function ThreadPage({
  deeds,
  open,
  side,
  subject,
  list,
  name,
  now,
  unseen,
  labels,
  rules,
  day,
  canMoveTo,
  notices,
  onGo,
  onFlag,
  onLabel,
  onList,
  onAgain,
  onBody,
  onLinks,
  onInSight,
  onOlder,
  onTrust,
  onUnseen,
  onMark,
  onRule,
  senders,
  onMove,
}: {
  /** What the keyboard shortcuts do here. */
  deeds?: Ref<PageDeeds>;
  open: OpenThread;
  /** The side that it comes in from, if it does. */
  side?: Side | undefined;
  /** What the list says that it is about, to show until core has given the thread. */
  subject: string | undefined;
  /** The list to go back to. */
  list: List;
  /** What that is called. */
  name: string;
  /** The thread as it is now, once core has given it. */
  now: Thread | undefined;
  /** Its messages that are unseen, by their IDs. */
  unseen: ReadonlySet<string>;
  /** The labels of its account. */
  labels: OwnLabel[];
  /** The rules of its account, once core has given them. */
  rules: RulesSeen;
  /** In short, the day that it waits for. */
  day: string | undefined;
  /** The places that core can move a thread to. */
  canMoveTo: ReadonlySet<string>;
  /** Where the notices are, over the bottom of the page. */
  notices: HTMLElement | null;
  onGo: (path: string) => void;
  onFlag: () => void;
  /** The user wants to choose its labels. */
  onLabel: () => void;
  onList: () => void;
  onAgain: () => void;
  onBody: Session["body"];
  onLinks: Session["links"];
  onInSight: Session["cameInSight"];
  /** The user wants older messages. */
  onOlder: () => void;
  onTrust: Session["trust"];
  onUnseen: () => void;
  onMark: OnMark;
  /** The user wants to make a rule from a message. */
  onRule: (message: Message) => void;
  senders?: Senders | undefined;
  onMove: (place: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  /** Where the app scrolled the page to. Anywhere else, the user did. */
  const topRef = useRef(0);
  // As it was at first. A newer list must not put a heading, and the focus, where there was none.
  const [listed] = useState(subject);
  const title = open.state === "shown" ? open.read.thread.subject : listed;
  const known = title !== undefined;
  const here = now?.place;
  const isOn = now !== undefined && isFlagged(now);
  const own = now ? labelsOn(now, labels) : [];
  const isShown = open.state === "shown";
  // Core marks the newest message that came in, so without one there is nothing to mark.
  const canMark = isShown && open.read.messages.some(({ direction }) => direction === "in");
  const main = useRef<HTMLElement>(null);
  useImperativeHandle(deeds, () => ({
    step: (way) => {
      const messages = [...(main.current?.querySelectorAll(".message") ?? [])];
      stepTo(
        messages.map((box) => ({ box, focus: box.querySelector("button") })),
        way,
        "start",
      );
    },
    move: (place) => {
      if (isShown && (place !== here || place === DAY.id) && canMoveTo.has(place)) {
        onMove(place);
      }
    },
    flag: () => isShown && onFlag(),
    mark: () => canMark && onUnseen(),
    label: () => isShown && onLabel(),
    leave: onList,
  }));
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
      <main className={side ? `reading from-${side}` : "reading"} ref={main}>
        <div className="keep">
          <Link to={list.path} className="back" onPress={onList}>
            <Icon name="back" />
            <bdi>{name}</bdi>
          </Link>
          {open.state === "shown" && (
            <fieldset aria-label="This conversation">
              {canMark && (
                <Deed icon="mail" onPress={onUnseen} name="Mark unseen">
                  Unseen
                </Deed>
              )}
              <Deed icon="flag" onPress={onFlag} name="Flagged" isOn={isOn}>
                {isOn ? "Flagged" : "Flag"}
              </Deed>
              <Deed icon="tag" onPress={onLabel} opens>
                Label
              </Deed>
              {QUIET.filter(({ id }) => id !== here && canMoveTo.has(id)).map((quiet) => (
                <Deed key={quiet.id} icon={quiet.id} onPress={() => onMove(quiet.id)}>
                  {quiet.name}
                </Deed>
              ))}
            </fieldset>
          )}
        </div>
        <div className="page">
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
              <Above oldest={open.read.messages.at(-1)?.id} topRef={topRef}>
                {own.length > 0 && (
                  <ul className="on" aria-label="Labels">
                    {own.map((label) => (
                      <li key={label.id}>
                        <Chip name={label.name} />
                      </li>
                    ))}
                  </ul>
                )}
                {now && (
                  <DoneByRules
                    account={open.account}
                    thread={now}
                    labels={labels}
                    rules={rules}
                    onGo={onGo}
                  />
                )}
              </Above>
              <Messages
                topRef={topRef}
                account={open.account}
                read={open.read}
                match={open.match}
                now={open.now}
                unseen={unseen}
                notices={notices}
                onBody={onBody}
                onLinks={onLinks}
                onInSight={onInSight}
                older={open.older}
                onOlder={onOlder}
                onTrust={onTrust}
                onMark={onMark}
                onRule={onRule}
                senders={senders}
              />
            </>
          )}
        </div>
      </main>
      {open.state === "shown" && (
        <div className="foot">
          <Boxes here={here} day={day} canMoveTo={canMoveTo} onMove={onMove} />
        </div>
      )}
    </>
  );
}

const stay = () => undefined;
const toggleOf = (card: HTMLElement | null | undefined) => card?.querySelector("button");
/** How much of a new message's first line has to show before it counts as in sight. */
const LEGIBLE = 0.9;

/** Says how many new messages are further down. Not who they are from, as one may be a forgery. */
const saysBelow = (many: number) =>
  many === 1 ? "New message below" : `${many} new messages below`;

/**
 * The oldest is on top, and the page starts at the first one that is open, or at the one that a search found. What comes
 * in later is added at the bottom, and never moves the page. A notice says so until it has been in sight. Older ones come
 * above, and what was at the top stays where it was on the screen.
 */
function Messages({
  topRef,
  account,
  read: { messages, next },
  match,
  now,
  unseen,
  notices,
  onBody,
  onLinks,
  onInSight,
  older,
  onOlder,
  onTrust,
  onMark,
  onRule,
  senders,
}: {
  topRef: RefObject<number>;
  account: string;
  read: ShownThread["read"];
  match: ShownThread["match"];
  now: Date;
  unseen: ReadonlySet<string>;
  notices: HTMLElement | null;
  onBody: Session["body"];
  onLinks: Session["links"];
  onInSight: Session["cameInSight"];
  older: Older;
  onOlder: () => void;
  onTrust: Session["trust"];
  onMark: OnMark;
  /** The user wants to make a rule from a message. */
  onRule: (message: Message) => void;
  senders: Senders | undefined;
}) {
  const [newest] = messages;
  const isOpen = (message: Message) =>
    message.id === match ||
    // What a search found comes first, so the newest opens beside it only if it is unseen.
    (message === newest && (match === undefined || !message.seen)) ||
    (message.direction === "in" && !message.seen && message.content.body !== undefined);
  const list = messages.toReversed();
  // As it was at first.
  const [start] = useState(() =>
    list.findIndex(match === undefined ? isOpen : ({ id }) => id === match),
  );
  const [count] = useState(messages.length);
  const [oldest] = useState(messages.at(-1)?.id);
  /** How many older ones came above those. */
  const above = list.findIndex(({ id }) => id === oldest);
  const isNew = messages.length - above > count;
  // How many have been in sight, from the top of what there was at first, of how many. Those that just came count once
  // the browser has said whether they are in sight. `said` is how many were further down when the last ones came.
  const [sight, setSight] = useState({ reached: count, of: count, said: 0 });
  const below = sight.of - sight.reached;

  const cards = useRef<(HTMLElement | null)[]>([]);
  // Again when an email has got its height, as the page may have been too short to go far enough. It stops once
  // the user has scrolled.
  const settle = useCallback(() => {
    if (Math.abs(window.scrollY - topRef.current) <= 1) {
      // With nothing above it, the page stays at its top.
      if (start > 0) {
        cards.current[start]?.scrollIntoView();
      }
      topRef.current = window.scrollY;
    }
  }, [start, topRef]);
  useLayoutEffect(settle, [settle]);

  useEffect(() => {
    const came = cards.current.slice(above + count);
    if (!newest || came.length === 0) {
      return undefined;
    }
    // The row of places covers the bottom of the page. Above the top counts, as the End key can go past the heading.
    const { scrollPaddingBottom } = getComputedStyle(document.documentElement);
    const covered = Number.parseFloat(scrollPaddingBottom) || 0;
    const watcher = new IntersectionObserver(
      (entries) => {
        // The first word of each comes whatever part is in sight.
        const inSight = entries.filter(({ intersectionRatio }) => intersectionRatio >= LEGIBLE);
        const last = came.findLastIndex((card) =>
          inSight.some(({ target }) => card?.contains(target)),
        );
        const of = count + came.length;
        setSight((before) => {
          const reached = Math.max(before.reached, count + last + 1);
          return { reached, of, said: of > before.of ? of - reached : before.said };
        });
        if (last === came.length - 1) {
          onInSight(newest);
        }
      },
      { rootMargin: `9999999px 0px -${covered}px 0px`, threshold: LEGIBLE },
    );
    // Nothing is in sight in a tab that nobody can see. Watching again says at once whether it is by now.
    const watch = () => {
      watcher.disconnect();
      if (document.visibilityState === "visible") {
        for (const card of came) {
          const heading = card?.querySelector("h2");
          if (heading) {
            watcher.observe(heading);
          }
        }
      }
    };
    watch();
    document.addEventListener("visibilitychange", watch);
    return () => {
      document.removeEventListener("visibilitychange", watch);
      watcher.disconnect();
    };
  }, [above, count, newest, onInSight]);

  /** The message at the top, and how far down the page that was. */
  const highest = useRef<{ id: string; top: number }>(undefined);
  const topmost = messages.at(-1)?.id;
  useLayoutEffect(() => {
    const topOf = (id: string | undefined) => {
      const card = cards.current[list.findIndex((one) => one.id === id)];
      return card ? card.getBoundingClientRect().top + window.scrollY : 0;
    };
    const was = highest.current;
    if (was && was.id !== topmost) {
      window.scrollBy(0, topOf(was.id) - was.top);
      // The button had the focus, and is gone after the last of them.
      if (next === undefined && document.activeElement === document.body) {
        toggleOf(cards.current[0])?.focus({ preventScroll: true });
      }
    }
    highest.current = topmost === undefined ? undefined : { id: topmost, top: topOf(topmost) };
  });

  const goBelow = () => {
    const card = cards.current[above + sight.reached];
    const { matches: still } = window.matchMedia("(prefers-reduced-motion: reduce)");
    card?.scrollIntoView({ behavior: still ? "auto" : "smooth" });
    toggleOf(card)?.focus({ preventScroll: true });
  };
  const getNewest = useCallback(() => toggleOf(cards.current.at(-1)), []);
  return (
    <>
      {next !== undefined && <OlderButton what="messages" state={older} onPress={onOlder} />}
      <div className="messages">
        {list.map((message, place) => (
          <Card
            key={message.id}
            ref={(card) => {
              cards.current[place] = card;
            }}
            account={account}
            message={message}
            now={now}
            unseen={unseen.has(message.id)}
            startsOpen={isOpen(message)}
            onBody={onBody}
            onLinks={onLinks}
            onTrust={onTrust}
            onMark={onMark}
            onRule={onRule}
            senders={senders}
            onShown={isNew || above > 0 ? stay : settle}
          />
        ))}
      </div>
      {/* It is always there, as a screen reader says only what changes in it. The key puts the same words in again. */}
      <output className="spoken">
        {below > 0 && <span key={sight.of}>{saysBelow(sight.said)}</span>}
      </output>
      {below > 0 &&
        notices &&
        createPortal(
          <div className="line below">
            <LineButton onPress={goBelow} heir={getNewest}>
              {saysBelow(below)}
            </LineButton>
          </div>,
          notices,
        )}
    </>
  );
}

function Card({
  ref,
  account,
  message,
  now,
  unseen,
  startsOpen,
  onBody,
  onLinks,
  onTrust,
  onMark,
  onRule,
  senders,
  onShown,
}: {
  ref: Ref<HTMLElement>;
  account: string;
  message: Message;
  now: Date;
  unseen: boolean;
  startsOpen: boolean;
  onBody: Session["body"];
  onLinks: Session["links"];
  onTrust: Session["trust"];
  onMark: OnMark;
  /** The user wants to make a rule from a message. */
  onRule: (message: Message) => void;
  senders: Senders | undefined;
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
  const from = message.participants.filter(({ role }) => role === "from");
  const names = from.map(shownName);
  const name = message.direction === "out" ? "You" : (names[0] ?? "Unknown sender");
  return (
    <article className={unseen ? "message unseen" : "message"} ref={ref} aria-labelledby={id}>
      <Mark name={name} />
      <h2>
        <button type="button" id={id} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="names">
            <Listing texts={message.direction === "out" || names.length === 0 ? [name] : names} />
          </span>
          {unseen && (
            <>
              {" "}
              <Unseen />{" "}
            </>
          )}
          <time dateTime={message.sortAt}>
            {(open ? fullTime : shortTime)(message.sortAt, now)}
          </time>
        </button>
      </h2>
      {open && (
        <>
          <Addresses message={message} from={from} onContact={senders?.onContact}>
            {message.direction === "in" && (
              <div className="acts">
                <Block sender={from.find(isEmail)} senders={senders} />
                <Button onPress={() => onRule(message)} quiet>
                  Make a rule
                </Button>
                <Button onPress={() => onMark(message, unseen)} quiet>
                  {unseen ? "Mark seen" : "Mark unseen"}
                </Button>
              </div>
            )}
          </Addresses>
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

const isEmail = ({ kind }: Person) => kind === "email";

/** Blocks the sender, or takes that back. Until it is known which of the two it is, it isn't there. */
function Block({ sender, senders }: { sender: Person | undefined; senders: Senders | undefined }) {
  const label = senders?.blocked;
  if (!sender || !label) {
    return null;
  }
  const contact = contactOf(sender.value, senders.contacts);
  return contact?.labels.includes(label.id) ? (
    <Button onPress={() => senders.onUnblock(contact, sender, label)} quiet>
      Unblock
    </Button>
  ) : (
    <Button onPress={() => senders.onBlock(sender)} quiet>
      Block
    </Button>
  );
}

/** Whose address it is from, and who it went to, with buttons beside them. */
function Addresses({
  message,
  from,
  onContact,
  children,
}: {
  message: Message;
  from: Person[];
  onContact: Senders["onContact"] | undefined;
  children: ReactNode;
}) {
  const { participants, participantCount, deliveredTo } = message;
  const own = new Set(deliveredTo.map((address) => address.toLowerCase()));
  const to = participants.filter(({ role }) => role !== "from");
  const others = to.map(({ value }) => value).filter((value) => !own.has(value.toLowerCase()));
  const shown = [...(own.size > 0 ? ["you"] : []), ...others.slice(0, MOST_PEOPLE)];
  // Core gives no more than 100 participants, and says how many there are.
  const more = participantCount - participants.length + others.slice(MOST_PEOPLE).length;
  return (
    <div className="addresses">
      <div>
        {from.length > 0 && (
          <p>
            {from.map((person, place) => (
              // Two can be the same, and the order never changes.
              <Fragment key={place}>
                {place > 0 && ", "}
                {onContact && message.direction === "in" && isEmail(person) ? (
                  <Button onPress={() => onContact(person)} quiet>
                    <bdi>{person.value}</bdi>
                  </Button>
                ) : (
                  <bdi>{person.value}</bdi>
                )}
              </Fragment>
            ))}
          </p>
        )}
        {shown.length > 0 && (
          <p>
            to <Listing texts={shown} more={more} />
          </p>
        )}
      </div>
      {children}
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
