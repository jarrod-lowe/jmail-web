import { type ReactNode, useRef } from "react";
import type { Thread } from "./core";
import { shortTime } from "./dates";
import { Front, type FrontNeeds, looksOf, type Ticked } from "./front";
import { Icon } from "./icons";
import { CardLabels } from "./label";
import { isFlagged, labelsOn, type OwnLabel } from "./labels";
import { shownName } from "./names";
import { Listing, Subject, Unseen, useDismiss } from "./parts";

/** How many subjects a folded card has room for. */
const MOST_SUBJECTS = 3;

/** The threads of one sender as one card. Pressing it shows their own cards, which are the children, or puts them away. */
export function Fold({
  path,
  threads,
  labels,
  now,
  isOpen,
  ticked,
  onOpen,
  onChoose,
  onClose,
  onMove,
  children,
  ...front
}: FrontNeeds & {
  path: string;
  /** The newest is first. */
  threads: Thread[];
  /** Those of their account. */
  labels: OwnLabel[];
  now: Date;
  isOpen: boolean;
  ticked: Ticked | undefined;
  onOpen: () => void;
  onChoose: () => void;
  /** Closes the row of places. */
  onClose: () => void;
  onMove: (place: string) => void;
  children: ReactNode;
}) {
  const head = useRef<HTMLDivElement>(null);
  useDismiss(head, front.moving === path, onClose, ".move");
  const [newest] = threads;
  // One address can come with several names.
  const names = [...new Set(threads.flatMap(({ people }) => people.map(shownName)))];
  const [first = "Unknown sender"] = names;
  const isUnseen = threads.some(({ seen }) => !seen);
  const flagged = threads.filter(isFlagged).length;
  const ids = new Set(threads.flatMap((thread) => labelsOn(thread, labels).map(({ id }) => id)));
  const own = labels.filter(({ id }) => ids.has(id));
  const all = `all ${threads.length}`;
  const look = isUnseen ? "thread unseen" : "thread";
  // It is in a button, which can have only spans in it.
  const text = (
    <>
      <span className="who">
        <span className="names">
          <Listing texts={names} />
        </span>
      </span>
      <span className="when">
        {/* Each card in it says so itself. */}
        {!isOpen && flagged > 0 && (
          <>
            <span className="flagged">
              <Icon name="flag" />
            </span>
            <span className="spoken">{flagged} flagged </span>
          </>
        )}
        {newest && <time dateTime={newest.lastAt}>{shortTime(newest.lastAt, now)}</time>}
        {!ticked && <Icon name={isOpen ? "up" : "down"} />}
      </span>
      <span className="subject">
        {isUnseen && (
          <>
            <Unseen />{" "}
          </>
        )}
        {threads.length} threads
      </span>
      {!isOpen && <Subjects threads={threads} />}
      {!isOpen && own.length > 0 && (
        <span className="where">
          <CardLabels labels={own} />
        </span>
      )}
    </>
  );
  const looks = ["row", "fold", isOpen && "open", ticked === "all" && "chosen"];
  return (
    <li className={looks.filter(Boolean).join(" ")} data-path={path}>
      <div
        ref={head}
        className={["head", ...looksOf(path, front, ticked !== undefined)]
          .filter(Boolean)
          .join(" ")}
      >
        <Front
          {...front}
          path={path}
          name={first}
          chooses={`Choose ${all} from ${first}`}
          moves={`Move ${all} from ${first}`}
          ticked={ticked}
          here={newest?.place}
          onChoose={onChoose}
          onMove={onMove}
        >
          {ticked ? (
            <div className={look}>{text}</div>
          ) : (
            <button type="button" className={look} aria-expanded={isOpen} onClick={onOpen}>
              {text}
            </button>
          )}
        </Front>
      </div>
      {isOpen && <ul className="nest">{children}</ul>}
    </li>
  );
}

/** What the newest of them are about, a line for each. */
function Subjects({ threads }: { threads: Thread[] }) {
  const isAll = threads.length <= MOST_SUBJECTS;
  const shown = threads.slice(0, MOST_SUBJECTS);
  return (
    <span className="subjects">
      {shown.map(({ id, subject, seen }) => (
        <span key={id} className={seen ? undefined : "unseen"}>
          {!seen && <span className="spoken">Unseen: </span>}
          <Subject text={subject} />
          {/* So that a screen reader stops between them. */}
          <span className="spoken">. </span>
        </span>
      ))}
      {!isAll && <span>and {threads.length - MOST_SUBJECTS} more</span>}
    </span>
  );
}
