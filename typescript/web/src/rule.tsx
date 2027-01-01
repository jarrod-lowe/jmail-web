import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { type RuleAddress, rulesPath } from "./address";
import type { LabelName, Rule } from "./core";
import { Icon } from "./icons";
import { Failed, Link } from "./parts";
import type { RuleNames, Way } from "./rules";
import type { Listed, Session } from "./session";
import { type Side, Smooth } from "./smooth";
import { eventName, lineOf, saysProblem } from "./words";

/** Something on the page that gets the focus once it is there, by the path of its rule. */
interface Next {
  path: string;
  what: string;
  /** Where its button was on the screen, so that it stays under the finger that pressed it. */
  top?: number;
}

/** The rules of each account, in the order that they run. */
export function RulesPage({
  at,
  side,
  back,
  accounts,
  names,
  session,
  onAgain,
}: {
  /** The rule that the address is for. */
  at: RuleAddress | undefined;
  side?: Side | undefined;
  /** Where to go back to, and what that is called. */
  back: { path: string; name: string; onPress: () => void };
  accounts: Listed[];
  /** What core calls what is in the steps. */
  names: RuleNames;
  session: Pick<Session, "turnRule" | "moveRule" | "deleteRule">;
  onAgain: () => void;
}) {
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = at && rulesPath({ at });
  /** The paths of the rules that are open. */
  const [open, setOpen] = useState<ReadonlySet<string>>(
    new Set(first === undefined ? [] : [first]),
  );
  const [next, setNext] = useState<Next | undefined>(
    first === undefined ? undefined : { path: first, what: ".open" },
  );
  /** What a screen reader says. */
  const [said, setSaid] = useState("");
  const isIn = (path: string) =>
    accounts.some(
      ({ id, rules }) =>
        rules.state === "shown" &&
        [...rules.rules.lists.flatMap((one) => one.rules), ...rules.rules.afterEverything].some(
          (rule) => rulesPath({ at: { account: id, rule: rule.id } }) === path,
        ),
    );
  /** The rule that was deleted last. If it comes back, it gets the focus. */
  const [gone, setGone] = useState<string>();
  const isBack = gone !== undefined && isIn(gone);

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    // "Undo" goes with its line, and gives the title the focus. What the user is doing elsewhere stays as it is.
    const has = document.activeElement;
    const isFree = has === document.body || has === heading.current || has?.closest(".moved");
    if (isBack && gone !== undefined && isFree) {
      find(main.current, { path: gone, what: ".open" })?.focus();
    }
  }, [isBack, gone]);

  const several = accounts.length > 1;
  const isLost =
    at !== undefined &&
    first !== undefined &&
    // It can also be one that the user has deleted just now.
    next?.path === first &&
    accounts.every(({ id, rules }) => id !== at.account || rules.state === "shown") &&
    !isIn(first);
  const toggle = (path: string) => {
    const now = new Set(open);
    if (!now.delete(path)) {
      now.add(path);
    }
    setOpen(now);
  };
  const looks = ["page", "rules", side && `from-${side}`];

  const rulesOf = ({ id: account, name: called, rules, labels }: Listed) => {
    if (rules.state === "failed") {
      const what = `Couldn’t get the rules${several ? ` of ${called}` : ""}.`;
      return <Failed what={what} onAgain={onAgain} />;
    }
    if (rules.state === "loading") {
      return <output>Loading…</output>;
    }
    const { lists, afterEverything } = rules.rules;
    const pathTo = (rule: Rule) => rulesPath({ at: { account, rule: rule.id } });
    const given = (rule: Rule) => ({
      rule,
      labels,
      names,
      onAgain,
      path: pathTo(rule),
      isOpen: open.has(pathTo(rule)),
      onToggle: () => toggle(pathTo(rule)),
    });
    return (
      <>
        {rules.isOld && (
          <p className="notice" role="alert">
            Couldn’t refresh. These are the rules as they were.
          </p>
        )}
        {lists.map(({ when, rules: all }) => (
          <section key={when}>
            <h3>{typeof names === "object" ? eventName(when, names) : "Your rules"}</h3>
            <p className="quiet">
              {all.length > 0 ? "In order, from the top." : "You have no rules here."}
            </p>
            <ul>
              {all.map((rule, nth) => (
                <Row
                  key={rule.id}
                  {...given(rule)}
                  can={{
                    isFirst: nth === 0,
                    isLast: nth === all.length - 1,
                    onTurn: (isOn) => void session.turnRule(account, rule, isOn),
                    onMove: (way, button) => {
                      const spot = way === "up" ? nth : nth + 2;
                      setSaid(`“${rule.name}” is now ${spot} of ${all.length}`);
                      const { top } = button.getBoundingClientRect();
                      setNext({ path: pathTo(rule), what: `.${way}`, top });
                      void session.moveRule(account, rule, way);
                    },
                    onDelete: () => {
                      const heir = all[nth + 1] ?? all[nth - 1];
                      setGone(pathTo(rule));
                      setSaid("");
                      if (heir) {
                        setNext({ path: pathTo(heir), what: ".open" });
                      } else {
                        heading.current?.focus();
                      }
                      void session.deleteRule(account, rule);
                    },
                  }}
                />
              ))}
            </ul>
          </section>
        ))}
        <section className="after">
          <h3>After everything</h3>
          <p className="quiet">jmail’s own. They always run last, and can’t be changed.</p>
          <ul>
            {afterEverything.map((rule) => (
              <Row key={rule.id} {...given(rule)} />
            ))}
          </ul>
        </section>
      </>
    );
  };

  return (
    <Smooth>
      <main className={looks.filter(Boolean).join(" ")} ref={main}>
        <p>
          <Link to={back.path} className="back" onPress={back.onPress}>
            <Icon name="back" />
            <bdi>{back.name}</bdi>
          </Link>
        </p>
        <h1 ref={heading} tabIndex={-1}>
          Rules
        </h1>
        {isLost && (
          <p className="notice" role="alert">
            That rule isn’t there any more.
          </p>
        )}
        {accounts.map((account) =>
          several ? (
            <section key={account.id} className="of" aria-label={account.name}>
              <h2>
                <bdi>{account.name}</bdi>
              </h2>
              {rulesOf(account)}
            </section>
          ) : (
            <div key={account.id} className="of">
              {rulesOf(account)}
            </div>
          ),
        )}
        {/* It is always there, as a screen reader says only what changes in it. */}
        <output className="unseen">{said}</output>
        <Settle within={main} next={next} onSettled={() => setNext(undefined)} />
      </main>
    </Smooth>
  );
}

function find(within: HTMLElement | null, { path, what }: Next): HTMLElement | null | undefined {
  return [...(within?.querySelectorAll<HTMLElement>(".row") ?? [])]
    .find((row) => row.dataset["path"] === path)
    ?.querySelector<HTMLElement>(what);
}

/**
 * Gives something the focus once it is there, and keeps it where it was on the screen. It is a part of its own, as that
 * has to come before Smooth looks at where each card is.
 */
function Settle({
  within,
  next,
  onSettled,
}: {
  within: { readonly current: HTMLElement | null };
  next: Next | undefined;
  onSettled: () => void;
}) {
  const settled = useEffectEvent(onSettled);
  useLayoutEffect(() => {
    const it = next && find(within.current, next);
    if (!next || !it) {
      return;
    }
    if (next.top === undefined) {
      it.focus();
    } else {
      window.scrollBy(0, it.getBoundingClientRect().top - next.top);
      it.focus({ preventScroll: true });
    }
    settled();
  });
  return null;
}

/** What the user can do with a rule. Core's own have nothing of this. */
interface Can {
  isFirst: boolean;
  isLast: boolean;
  onTurn: (isOn: boolean) => void;
  onMove: (way: Way, button: HTMLElement) => void;
  onDelete: () => void;
}

/** One rule, which opens to what it does. */
function Row({
  rule,
  labels,
  names,
  onAgain,
  path,
  isOpen,
  onToggle,
  can,
}: {
  rule: Rule;
  labels: LabelName[];
  names: RuleNames;
  onAgain: () => void;
  path: string;
  isOpen: boolean;
  onToggle: () => void;
  can?: Can;
}) {
  const { name, description, enabled, problem } = rule;
  const body = useId();
  return (
    <li className="row" data-path={path}>
      <h4>
        <button
          type="button"
          className="open"
          aria-expanded={isOpen}
          aria-controls={body}
          onClick={onToggle}
        >
          <span className="about">
            <bdi className={enabled ? undefined : "off"}>{name}</bdi>
            {!isOpen && description !== undefined && (
              <small>
                <bdi>{description}</bdi>
              </small>
            )}
          </span>
          {!enabled && <span className="count">Off</span>}
          <Icon name={isOpen ? "up" : "down"} />
        </button>
      </h4>
      {problem !== undefined && <p className="wrong">{saysProblem(problem)}</p>}
      <div id={body} hidden={!isOpen}>
        {isOpen && (
          <>
            {description !== undefined && (
              <p className="quiet">
                <bdi>{description}</bdi>
              </p>
            )}
            <Steps rule={rule} labels={labels} names={names} onAgain={onAgain} />
            {can && <Foot name={name} isOn={enabled} {...can} />}
          </>
        )}
      </div>
    </li>
  );
}

/** What a rule does, one step in each line. */
function Steps({
  rule: { when, steps },
  labels,
  names,
  onAgain,
}: {
  rule: Rule;
  labels: LabelName[];
  names: RuleNames;
  onAgain: () => void;
}) {
  if (names === "loading") {
    return <output>Loading…</output>;
  }
  if (names === "failed") {
    return <Failed what="Couldn’t get what its steps say." onAgain={onAgain} />;
  }
  return (
    <ol>
      {steps.map((step, nth) => {
        const { kind, parts } = lineOf(step, { names, when, labels });
        return (
          // Steps have nothing else to tell them apart, and change only together.
          <li key={nth}>
            <span className="nth">{nth + 1}</span>
            <span className="kind">{kind}</span>
            <span>
              {parts.map(({ as, text }, place) => (
                <span key={place} className={as}>
                  {as === "word" ? text : <bdi>{text}</bdi>}
                </span>
              ))}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** What can be done with a rule. */
function Foot({
  name,
  isOn,
  isFirst,
  isLast,
  onTurn,
  onMove,
  onDelete,
}: Can & { name: string; isOn: boolean }) {
  const ways = [
    { way: "up", isEnd: isFirst },
    { way: "down", isEnd: isLast },
  ] as const;
  return (
    <div className="do">
      {ways.map(({ way, isEnd }) => (
        <button
          key={way}
          type="button"
          className={`way ${way}`}
          aria-label={`Move ${way}: ${name}`}
          title={`Move ${way}`}
          // It can still have the focus, which would be nowhere once the rule is at the end.
          aria-disabled={isEnd}
          onClick={({ currentTarget }) => !isEnd && onMove(way, currentTarget)}
        >
          <Icon name={way} />
        </button>
      ))}
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={isOn}
        aria-label={`On: ${name}`}
        onClick={() => onTurn(!isOn)}
      >
        <span className="track" />
        <span aria-hidden="true">{isOn ? "On" : "Off"}</span>
      </button>
      <button
        type="button"
        className="link delete"
        aria-label={`Delete: ${name}`}
        onClick={onDelete}
      >
        Delete
      </button>
    </div>
  );
}
