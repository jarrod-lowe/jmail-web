import { Component, createRef, type ReactNode, type RefObject } from "react";
import { rulesPath } from "./address";
import type { Rule, Thread } from "./core";
import type { OwnLabel } from "./labels";
import { FLAGGED, placeName } from "./lists";
import { Link } from "./parts";
import type { RulesSeen } from "./rules";

/** Something that a rule did to a thread. */
interface Did {
  /** The ID of the label that says it. */
  label: string;
  /** What it did. A part that is a name was written by somebody. */
  says: ReactNode;
  /** The ID of the rule, or `core`. */
  by: string;
}

/**
 * What rules did to a thread, the first on top. It is only what the thread's labels say, one of which is its place. So
 * nothing is known of a label that was taken off, or of where the thread was before the last place.
 */
function didTo({ place, labels }: Thread, own: OwnLabel[]): Did[] {
  return (
    labels
      // Those that are as old as each other stay as core gives them.
      .toSorted((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0))
      .flatMap(({ id, by, from }) => {
        if (!by || by === "you") {
          return [];
        }
        // Until core answers a move, the label is still that of the place before.
        const says = id === place ? saysMove(id, by, from) : saysLabel(id, by, own);
        return says ? [{ label: id, says, by }] : [];
      })
  );
}

function saysLabel(id: string, by: string, own: OwnLabel[]): ReactNode {
  if (by === "core") {
    return undefined;
  }
  if (id === FLAGGED.id) {
    return FLAGGED.name;
  }
  const label = own.find((one) => one.id === id);
  return (
    label && (
      <>
        Label <bdi>{label.name}</bdi>
      </>
    )
  );
}

function saysMove(id: string, by: string, from: string | undefined): string | undefined {
  const to = placeName(id);
  // Core puts a new thread in Sweep if no rule put it anywhere, and that is nothing to speak of.
  if (to === undefined || (by === "core" && !from)) {
    return undefined;
  }
  if (!from) {
    return `Put in ${to}`;
  }
  const before = placeName(from);
  return before === undefined ? `Moved to ${to}` : `Moved from ${before} to ${to}`;
}

/** The IDs of the rules whose names a thread's page needs. */
export const rulesOn = (thread: Thread, own: OwnLabel[]): string[] =>
  didTo(thread, own)
    .map(({ by }) => by)
    .filter((by) => by !== "core");

/** Says which rule did what to a thread. Nothing if none did anything. */
export function DoneByRules({
  account,
  thread,
  labels,
  rules,
  onGo,
}: {
  account: string;
  thread: Thread;
  /** The labels of its account. */
  labels: OwnLabel[];
  /** The rules of its account, once core has given them. */
  rules: RulesSeen;
  onGo: (path: string) => void;
}) {
  const did = didTo(thread, labels);
  return (
    did.length > 0 && (
      <ul className="by" aria-label="Done by rules">
        {did.map(({ label, says, by }) => {
          const rule = find(rules, by);
          const path = rulesPath({ at: { account, rule: by } });
          return (
            <li key={label}>
              {says}: by{" "}
              {rule ? (
                <Link to={path} className="link" onPress={() => onGo(path)}>
                  <bdi>{rule.name}</bdi>
                </Link>
              ) : (
                saysNoName(by, rules)
              )}
            </li>
          );
        })}
      </ul>
    )
  );
}

function find(seen: RulesSeen, id: string): Rule | undefined {
  return seen.state === "shown"
    ? seen.rules.lists.flatMap(({ rules }) => rules).find((rule) => rule.id === id)
    : undefined;
}

function saysNoName(by: string, seen: RulesSeen): string {
  if (by === "core") {
    return "jmail itself";
  }
  // Those that the app has may be older than the rule.
  return seen.state === "shown" && !seen.isOld && !seen.isLoading
    ? "a rule that was deleted"
    : "a rule";
}

/**
 * Holds what can change above the messages of an open thread while somebody reads them, and keeps what is under it where
 * it is on the screen. At the very top of the page it doesn't, as the title is there.
 */
export class Above extends Component<
  {
    /** The oldest message that shows. When another is, the messages keep their place themselves. */
    oldest: string | undefined;
    /** Where the app scrolled the page to. */
    topRef: RefObject<number>;
    children: ReactNode;
  },
  object,
  number
> {
  private readonly box = createRef<HTMLDivElement>();

  override getSnapshotBeforeUpdate(): number {
    return this.height();
  }

  override componentDidUpdate({ oldest }: Above["props"], _state: object, before: number): void {
    const by = this.height() - before;
    const { topRef } = this.props;
    const was = window.scrollY;
    if (by !== 0 && was > 0 && oldest === this.props.oldest) {
      // Most browsers do it by themselves, later, and both would move it twice.
      const isByBrowser = CSS.supports("overflow-anchor", "auto");
      if (!isByBrowser) {
        window.scrollBy(0, by);
      }
      topRef.current += isByBrowser ? by : window.scrollY - was;
    }
  }

  override render(): ReactNode {
    return (
      <div className="had" ref={this.box}>
        {this.props.children}
      </div>
    );
  }

  /** How much room it takes, with the space around it. */
  private height(): number {
    const box = this.box.current;
    if (!box?.offsetHeight || !box.parentElement) {
      return 0;
    }
    const space = Number.parseFloat(getComputedStyle(box.parentElement).rowGap) || 0;
    return box.offsetHeight + space + (Number.parseFloat(getComputedStyle(box).marginTop) || 0);
  }
}
