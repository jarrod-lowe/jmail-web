import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { isNewRule, newRulePath, type RuleAddress, rulesPath } from "./address";
import type { DefaultRule, Rule } from "./core";
import { type Draft, isChanged, ownNames } from "./draft";
import { Editor, inStep } from "./edit";
import { Icon } from "./icons";
import { type Choice, type Known, StepsOf } from "./offer";
import { Button, Failed, Link, Ways } from "./parts";
import type { RuleNames, StartingSeen, Way } from "./rules";
import type { Listed, Session } from "./session";
import { type Side, Smooth } from "./smooth";
import { missingFrom, newCopy, nthAt, offerFor, spotAt } from "./starting";
import { eventName, saysProblem } from "./words";

/** Something on the page that gets the focus once it is there, by the path of its rule or its line with a +. */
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
  drafts,
  starting,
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
  /** The rules that the user is changing, by their paths. */
  drafts: ReadonlyMap<string, Draft>;
  starting: StartingSeen;
  session: Pick<
    Session,
    | "turnRule"
    | "moveRule"
    | "deleteRule"
    | "addRule"
    | "takeSteps"
    | "keepSteps"
    | "editRule"
    | "newRule"
    | "changeDraft"
    | "saveDraft"
    | "dropDraft"
  >;
  onAgain: () => void;
}) {
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const wanted = at && rulesPath({ at });
  /** A new rule that isn't there any more was saved or cancelled, or went with the tab, so nothing is wrong. */
  const first = at && isNewRule(at) && !drafts.has(wanted ?? "") ? undefined : wanted;
  /** The paths of the rules that are open. */
  const [open, setOpen] = useState<ReadonlySet<string>>(
    new Set([...(first === undefined ? [] : [first]), ...drafts.keys()]),
  );
  const [next, setNext] = useState<Next | undefined>(() => {
    const openStep = first === undefined ? undefined : drafts.get(first)?.open;
    // In a new rule that is the next thing to fill in. Another starts at its name.
    const isInStep = at && isNewRule(at) && openStep !== undefined;
    const what = isInStep ? inStep(openStep) : ".open";
    return first === undefined ? undefined : { path: first, what };
  });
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
    !isNewRule(at) &&
    !isIn(first);
  const toggle = (path: string) => {
    const now = new Set(open);
    if (!now.delete(path)) {
      now.add(path);
    }
    setOpen(now);
  };
  const save = async (path: string) => {
    const saved = await session.saveDraft(path);
    if (saved === undefined) {
      return;
    }
    setOpen((now) => new Set(now).add(saved));
    const has = document.activeElement;
    // The user can be somewhere else by now.
    if (has === document.body || rowOf(main.current, saved) === has?.closest(".row")) {
      setNext({ path: saved, what: ".open" });
    }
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
    const missing = typeof starting === "object" ? missingFrom(lists, starting) : [];
    /** What a button did takes it away, so its rule gets the focus. */
    const settleOn = (rule: Rule) => setNext({ path: pathTo(rule), what: ".open" });
    const offerOf = (rule: Rule): Choice | undefined => {
      const offer = typeof starting === "object" ? offerFor(rule, starting) : undefined;
      return (
        offer && {
          ...offer,
          onTake: () => {
            settleOn(rule);
            void session.takeSteps(account, rule, offer.now);
          },
          onKeep: () => {
            settleOn(rule);
            void session.keepSteps(account, rule, offer.now);
          },
        }
      );
    };
    /** What the editor knows of the account. */
    const named = typeof names === "object" && {
      names,
      labels,
      own: ownNames(
        lists.flatMap((one) => one.rules.flatMap(({ steps }) => steps)),
        { names, labels, when: "" },
      ),
    };
    const add = (one: DefaultRule, rule: Rule) => {
      settleOn(rule);
      void session.addRule(account, one);
    };
    /** What shows in the card with this path, if the user is changing its rule. `heir` gets the focus if they cancel. */
    const editorOf = (path: string, heir: Next, place?: ComponentProps<typeof Ways>) => {
      const draft = drafts.get(path);
      return (
        draft &&
        named && (
          <Editor
            draft={draft}
            given={{ ...named, when: draft.when, thread: draft.thread }}
            place={place}
            onChange={(become) => session.changeDraft(path, become)}
            onSave={() => void save(path)}
            onCancel={() => {
              setNext(heir);
              session.dropDraft(path);
            }}
            onFocus={(what, top) => setNext({ path, what, ...(top !== undefined && { top }) })}
            onSay={setSaid}
          />
        )
      );
    };
    const given = (rule: Rule, path = pathTo(rule)) => ({
      rule,
      labels,
      names,
      onAgain,
      path,
      isOpen: open.has(path),
      onToggle: () => toggle(path),
    });
    /** There is one new rule at a time, and until it is saved there is no way to begin another. */
    const fresh = newRulePath(account);
    const made = typeof names === "object" ? drafts.get(fresh) : undefined;
    const plusAt = (when: string, nth: number) => `${fresh}/${when}/${nth}`;
    /** The new rule, in its place among the others. */
    const newRow = (all: Rule[], { when, name, place }: Draft) => {
      const nth = place ? nthAt(all, place) : all.length;
      const title = name.trim() || "New rule";
      const rule = { id: "", when, name: title, enabled: true, steps: [] };
      const ways = {
        name: title,
        isFirst: nth === 0,
        isLast: nth === all.length,
        onMove: (way: Way, button: HTMLElement) => {
          const to = way === "up" ? nth - 1 : nth + 1;
          setSaid(`“${title}” is now ${to + 1} of ${all.length + 1}`);
          setNext({ path: fresh, what: `.way.${way}`, top: button.getBoundingClientRect().top });
          session.changeDraft(fresh, (now) => ({ ...now, place: spotAt(all, to) }));
        },
      };
      const heir = { path: plusAt(when, nth), what: "button" };
      const row = (
        <Row
          key={fresh}
          {...given(rule, fresh)}
          editor={editorOf(fresh, heir, ways)}
          isUnsaved={isUnsaved(made)}
        />
      );
      return { nth, row };
    };
    /** Puts the new rule between the cards of its list, or the lines that begin one. */
    const withNew = (when: string, all: Rule[], rows: ReactNode[]) => {
      if (made) {
        const { nth, row } = newRow(all, made);
        return made.when === when ? rows.toSpliced(nth, 0, row) : rows;
      }
      if (typeof names !== "object") {
        return rows;
      }
      const list = eventName(when, names);
      const plus = (nth: number) => {
        const under = all[nth];
        const end = all.length > 0 ? `at the end of “${list}”` : `in “${list}”`;
        return (
          <Plus
            key={plusAt(when, nth)}
            path={plusAt(when, nth)}
            name={`New rule ${under ? `above “${under.name}”` : end}`}
            onPress={() => {
              setOpen((now) => new Set(now).add(fresh));
              setNext({ path: fresh, what: '[name="name"]' });
              session.newRule(account, when, spotAt(all, nth));
            }}
          />
        );
      };
      return [...rows.flatMap((row, nth) => [plus(nth), row]), plus(all.length)];
    };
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
              {withNew(
                when,
                all,
                all.map((rule, nth) => (
                  <Row
                    key={rule.id}
                    {...given(rule)}
                    offer={offerOf(rule)}
                    editor={editorOf(pathTo(rule), { path: pathTo(rule), what: ".edit" })}
                    isUnsaved={isUnsaved(drafts.get(pathTo(rule)))}
                    can={{
                      isFirst: nth === 0,
                      isLast: nth === all.length - 1,
                      onTurn: (isOn) => void session.turnRule(account, rule, isOn),
                      onMove: (way, button) => {
                        const spot = way === "up" ? nth : nth + 2;
                        setSaid(`“${rule.name}” is now ${spot} of ${all.length}`);
                        const { top } = button.getBoundingClientRect();
                        setNext({ path: pathTo(rule), what: `.way.${way}`, top });
                        void session.moveRule(account, rule, way);
                      },
                      ...(typeof names === "object" && {
                        onEdit: () => {
                          settleOn(rule);
                          session.editRule(account, rule);
                        },
                      }),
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
                )),
              )}
            </ul>
          </section>
        ))}
        {missing.length > 0 && (
          <Missing number={missing.length}>
            {missing.map((one) => {
              const rule = newCopy(one, lists);
              return (
                <Row key={one.id} {...given(rule)}>
                  {typeof names === "object" && (
                    <p className="quiet">It goes under “{eventName(one.when, names)}”.</p>
                  )}
                  <div className="actions">
                    <Button name={`Add: ${one.name}`} onPress={() => add(one, rule)}>
                      Add
                    </Button>
                  </div>
                </Row>
              );
            })}
          </Missing>
        )}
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
        {starting === "failed" && (
          <p className="quiet">
            Couldn’t get the starting rules.{" "}
            <Button onPress={onAgain} quiet>
              Try again
            </Button>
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
        <output className="spoken">{said}</output>
        <Settle within={main} next={next} onSettled={() => setNext(undefined)} />
      </main>
    </Smooth>
  );
}

/** A line between two rules, or at an end, that begins a new one there. */
const Plus = ({ path, name, onPress }: { path: string; name: string; onPress: () => void }) => (
  <li className="gap" data-path={path}>
    <button type="button" aria-label={name} title="New rule" onClick={onPress}>
      <span>
        <Icon name="plus" />
      </span>
    </button>
  </li>
);

/** The starting rules that an account doesn't have, out of the way until the user wants to see them. */
function Missing({ number, children }: { number: number; children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const body = useId();
  return (
    <section className="lack">
      <h3>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={body}
          onClick={() => setOpen(!isOpen)}
        >
          Starting rules you don’t have <span className="count">{number}</span>
          <Icon name={isOpen ? "up" : "down"} />
        </button>
      </h3>
      <div id={body} hidden={!isOpen}>
        {isOpen && (
          <>
            <p className="quiet">
              Ones that jmail added later, or that you deleted. None of them runs unless you add it.
            </p>
            <ul>{children}</ul>
          </>
        )}
      </div>
    </section>
  );
}

const isUnsaved = (draft: Draft | undefined) => draft !== undefined && isChanged(draft);

const rowOf = (within: HTMLElement | null, path: string) =>
  [...(within?.querySelectorAll<HTMLElement>("[data-path]") ?? [])].find(
    (row) => row.dataset["path"] === path,
  );

const find = (within: HTMLElement | null, { path, what }: Next) =>
  rowOf(within, path)?.querySelector<HTMLElement>(what);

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
  /** Not before core has said what a rule can be made of. */
  onEdit?: () => void;
  onDelete: () => void;
}

/** One rule, which opens to what it does. */
function Row({
  rule,
  path,
  isOpen,
  onToggle,
  offer,
  editor,
  isUnsaved: hasChanges = false,
  can,
  children,
  ...known
}: Known & {
  rule: Rule;
  path: string;
  isOpen: boolean;
  onToggle: () => void;
  /** The steps of its starting rule, if it has others. */
  offer?: Choice | undefined;
  /** What shows in place of its steps while the user changes them. */
  editor?: ReactNode;
  /** The user has changed something that isn't saved. */
  isUnsaved?: boolean;
  can?: Can;
  /** What is under its steps. */
  children?: ReactNode;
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
          {hasChanges && <span className="count changed">Not saved</span>}
          {offer?.isNew && !editor && <span className="count changed">Changed</span>}
          {!enabled && <span className="count">Off</span>}
          <Icon name={isOpen ? "up" : "down"} />
        </button>
      </h4>
      {problem !== undefined && <p className="wrong">{saysProblem(problem)}</p>}
      <div id={body} hidden={!isOpen}>
        {isOpen && editor}
        {isOpen && !editor && (
          <>
            {description !== undefined && (
              <p className="quiet">
                <bdi>{description}</bdi>
              </p>
            )}
            <StepsOf rule={rule} offer={offer} {...known} />
            {children}
            {can && <Foot name={name} isOn={enabled} {...can} />}
          </>
        )}
      </div>
    </li>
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
  onEdit,
  onDelete,
}: Can & { name: string; isOn: boolean }) {
  return (
    <div className="do">
      <Ways name={name} isFirst={isFirst} isLast={isLast} onMove={onMove} />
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
      {onEdit && (
        <button type="button" className="link edit" aria-label={`Edit: ${name}`} onClick={onEdit}>
          Edit
        </button>
      )}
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
