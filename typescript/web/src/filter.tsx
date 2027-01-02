import { type ReactNode, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Person } from "./core";
import { Dialog } from "./dialog";
import {
  addressIn,
  datesProblem,
  type Filters,
  FIRST_DAY,
  type Last,
  LAST_DAY,
  LASTS,
  MOST_CHOSEN,
  personKey,
  saysLabelled,
  saysLast,
  saysPeople,
  saysPlaces,
  saysWhen,
  type When,
} from "./filters";
import { Icon } from "./icons";
import { FLAGGED, type List, placeName, UNREAD } from "./lists";
import { visible } from "./names";
import { Button } from "./parts";
import type { Listed } from "./session";

/** What can be chosen from. */
export interface Choices {
  /** Those in the results, or in the list that shows. */
  people: Person[];
  /** The IDs of all places that there are. */
  places: string[];
  accounts: Listed[];
}

const DIALOGS = { from: FromDialog, when: WhenDialog, places: PlacesDialog, labels: LabelsDialog };
type Opens = keyof typeof DIALOGS;

/**
 * The filters, in a row. Two of them change at a press, and the others in a dialog, which says what it changed only
 * at "Done", as each change may search, and that costs. `onChange` shows the new search at once, if there is one.
 */
export function FilterRow({
  id,
  filters,
  choices,
  onChange,
}: {
  id: string;
  filters: Filters;
  choices: Choices;
  onChange: (filters: Filters) => void;
}) {
  const [open, setOpen] = useState<Opens>();
  const { accounts } = choices;
  const names = accounts
    .flatMap(({ labels }) => labels)
    .filter((label) => filters.labels.includes(label.id))
    .map(({ name }) => name);
  /** The page of a new search has buttons of its own, and the focus goes to the same one there. */
  const change = (by: string, some: Partial<Filters>) => {
    flushSync(() => onChange({ ...filters, ...some }));
    focusOn(by);
  };
  const opener = (what: Opens, name: string, unset: string, says: string | undefined) => (
    <button
      type="button"
      data-filter={what}
      className={says === undefined ? undefined : "set"}
      aria-haspopup="dialog"
      onClick={() => setOpen(what)}
    >
      {(says ?? unset) !== name && <span className="unseen">{name}: </span>}
      <bdi>{says ?? unset}</bdi>
      <Icon name="down" />
    </button>
  );
  const toggle = (what: "unread" | "flagged", { name, icon = "" }: List) => (
    <button
      type="button"
      data-filter={what}
      aria-pressed={filters[what]}
      onClick={() => change(what, { [what]: !filters[what] })}
    >
      <Icon name={icon} />
      {name}
      {filters[what] && <Icon name="close" />}
    </button>
  );
  const Open = open && DIALOGS[open];
  return (
    <fieldset id={id} className="filters" aria-label="Filters">
      {opener("from", "From", "From", saysPeople(filters.from))}
      {opener("when", "When", "Any time", saysWhen(filters.when))}
      {opener("places", "Place", "Any place", saysPlaces(filters.places))}
      {opener("labels", "Label", "Label", saysLabelled(names))}
      {toggle("unread", UNREAD)}
      {toggle("flagged", FLAGGED)}
      {Open && (
        <Open
          filters={filters}
          choices={choices}
          onDone={(some) => {
            // Safari doesn't give a button the focus when it is pressed, so the dialog may not know it.
            flushSync(() => setOpen(undefined));
            focusOn(open);
            if (some) {
              change(open, some);
            }
          }}
        />
      )}
    </fieldset>
  );
}

const focusOn = (filter: string) =>
  document
    .querySelector<HTMLElement>(`.filters [data-filter="${filter}"]`)
    ?.focus({ preventScroll: true });

interface Chooses {
  filters: Filters;
  choices: Choices;
  /** The dialog closes, with what the user changed in it. With nothing, all stays as it was. */
  onDone: (some?: Partial<Filters>) => void;
}

/** Whether two sets of IDs differ. */
const differ = (some: ReadonlySet<string>, others: string[]) =>
  some.size !== others.length || others.some((one) => !some.has(one));

/** Puts something in, or takes it out. */
function toggled(chosen: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(chosen);
  if (!next.delete(id)) {
    next.add(id);
  }
  return next;
}

/** On a phone the keyboard would hide what there is to tick. */
const isTouched = () => window.matchMedia("(pointer: coarse)").matches;

const TOO_MANY = `You can choose up to ${MOST_CHOSEN}.`;

function FromDialog({ filters: { from }, choices, onDone }: Chooses) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(from.map(personKey)));
  /** Those that the user typed, the last on top. */
  const [added, setAdded] = useState<Person[]>([]);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string>();
  const [isPhone] = useState(isTouched);
  const field = useRef<HTMLInputElement>(null);
  const people = [
    ...new Map([...added, ...from, ...choices.people].map((one) => [personKey(one), one])),
  ];
  const tick = (key: string) => {
    const isFull = !chosen.has(key) && chosen.size >= MOST_CHOSEN;
    setProblem(isFull ? TOO_MANY : undefined);
    if (!isFull) {
      setChosen(toggled(chosen, key));
    }
  };
  const those = (now: ReadonlySet<string>) =>
    people.flatMap(([key, one]) => (now.has(key) ? [one] : []));
  const refuse = (why: string) => {
    setProblem(why);
    field.current?.focus();
  };
  /** Adds what was typed, and gives all who are then chosen, or nothing if it can't be added. */
  const add = (): Person[] | undefined => {
    const value = addressIn(typed);
    if (value === undefined) {
      refuse("Type a whole address, such as name@example.com.");
      return undefined;
    }
    const person = { kind: "email", value };
    const key = personKey(person);
    if (!chosen.has(key) && chosen.size >= MOST_CHOSEN) {
      refuse(TOO_MANY);
      return undefined;
    }
    const isNew = !people.some(([there]) => there === key);
    const now = new Set([...chosen, key]);
    setChosen(now);
    setAdded(isNew ? [person, ...added] : added);
    setTyped("");
    setProblem(undefined);
    return [...(isNew ? [person] : []), ...those(now)];
  };
  const done = () => {
    const now = typed.trim() === "" ? those(chosen) : add();
    if (now) {
      onDone(differ(new Set(now.map(personKey)), from.map(personKey)) ? { from: now } : undefined);
    }
  };
  return (
    <Dialog title="From" onClose={() => onDone()}>
      <form
        className="field"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          ref={field}
          type="email"
          aria-label="A whole email address"
          placeholder="A whole email address"
          value={typed}
          autoComplete="off"
          data-first={isPhone && people.length > 0 ? undefined : true}
          onChange={({ target }) => {
            setTyped(target.value);
            setProblem(undefined);
          }}
        />
        <button type="submit" className="btn">
          Add
        </button>
      </form>
      <Problem says={problem} />
      <div className="list">
        <fieldset className="ticks" aria-label="People">
          {people.map(([key, { name, value }], nth) => (
            <Tick
              key={key}
              isOn={chosen.has(key)}
              isFirst={isPhone && nth === 0}
              onTick={() => tick(key)}
            >
              {name !== undefined && visible(name) ? (
                <span>
                  <bdi>{name.trim()}</bdi>{" "}
                  <small>
                    <bdi>{value}</bdi>
                  </small>
                </span>
              ) : (
                <bdi>{value}</bdi>
              )}
            </Tick>
          ))}
        </fieldset>
      </div>
      <End
        onClear={() => {
          setChosen(new Set());
          setTyped("");
          setProblem(undefined);
        }}
        onDone={done}
      />
    </Dialog>
  );
}

function WhenDialog({ filters: { when }, onDone }: Chooses) {
  const group = useId();
  const [kind, setKind] = useState<Last | "any" | "days">(
    when ? ("last" in when ? when.last : "days") : "any",
  );
  const [days, setDays] = useState({ from: "", to: "", ...when });
  const { from, to } = days;
  const [problem, setProblem] = useState<string>();
  const fields = { from: useRef<HTMLInputElement>(null), to: useRef<HTMLInputElement>(null) };
  const now = ((): When | undefined => {
    if (kind !== "days") {
      return kind === "any" ? undefined : { last: kind };
    }
    return from === "" && to === ""
      ? undefined
      : { ...(from !== "" && { from }), ...(to !== "" && { to }) };
  })();
  const isNew = JSON.stringify([now]) !== JSON.stringify([when]);
  /** The browser gives such a date as an empty one, and it would be left out without a word. */
  const halfTyped = () => {
    const which = (["from", "to"] as const).find((one) => fields[one].current?.validity.badInput);
    return which && { which, says: "Type the whole date, or leave it empty." };
  };
  /** Only now does it say what is wrong, as until then the user may still be typing. */
  const done = () => {
    const wrong = kind === "days" ? (halfTyped() ?? datesProblem(from, to)) : undefined;
    if (wrong) {
      setProblem(wrong.says);
      fields[wrong.which].current?.focus();
    } else {
      onDone(isNew ? { when: now } : undefined);
    }
  };
  const radio = (value: typeof kind, name: string) => (
    <label key={value}>
      <input
        type="radio"
        name={group}
        checked={kind === value}
        data-first={kind === value ? true : undefined}
        onChange={() => {
          setKind(value);
          setProblem(undefined);
        }}
      />
      <span>{name}</span>
    </label>
  );
  const day = (which: "from" | "to", name: string) => (
    <label>
      {name}
      <input
        ref={fields[which]}
        type="date"
        min={FIRST_DAY}
        max={LAST_DAY}
        value={days[which]}
        onChange={({ target }) => {
          setDays({ ...days, [which]: target.value });
          setProblem(undefined);
        }}
      />
    </label>
  );
  return (
    <Dialog title="When" onClose={() => onDone()}>
      <div className="list">
        <fieldset className="ticks" aria-label="When">
          {radio("any", "Any time")}
          {LASTS.map((last) => radio(last, saysLast(last)))}
          {radio("days", "Choose dates")}
        </fieldset>
        {kind === "days" && (
          <div className="days">
            {day("from", "From")}
            {day("to", "To")}
          </div>
        )}
      </div>
      <Problem says={problem} />
      <End onDone={done} />
    </Dialog>
  );
}

function PlacesDialog({ filters: { places }, choices, onDone }: Chooses) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(places));
  const all = choices.places.filter((id) => placeName(id) !== undefined);
  const done = () =>
    onDone(differ(chosen, places) ? { places: all.filter((id) => chosen.has(id)) } : undefined);
  return (
    <Dialog title="Place" onClose={() => onDone()}>
      <div className="list">
        <fieldset className="ticks" aria-label="Places">
          {all.map((id, nth) => (
            <Tick
              key={id}
              isOn={chosen.has(id)}
              isFirst={nth === 0}
              onTick={() => setChosen(toggled(chosen, id))}
            >
              <Icon name={id} />
              <span>{placeName(id)}</span>
            </Tick>
          ))}
        </fieldset>
      </div>
      <End onClear={() => setChosen(new Set())} onDone={done} />
    </Dialog>
  );
}

/** An email has to have all the labels, and each label is of one account. So only those of one can be ticked. */
function LabelsDialog({ filters: { labels }, choices: { accounts }, onDone }: Chooses) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(labels));
  const [problem, setProblem] = useState<string>();
  const own = accounts.map(({ id, name, labels: all }) => ({
    id,
    name,
    // Core doesn't know one that it hasn't made yet.
    labels: all.filter(({ isNew }) => !isNew),
  }));
  const isOfChosen = (all: { id: string }[]) => all.some(({ id }) => chosen.has(id));
  const isAny = own.some((one) => isOfChosen(one.labels));
  const first = own.flatMap((one) => one.labels)[0];
  const tick = (id: string) => {
    const isFull = !chosen.has(id) && chosen.size >= MOST_CHOSEN;
    setProblem(isFull ? TOO_MANY : undefined);
    if (!isFull) {
      setChosen(toggled(chosen, id));
    }
  };
  const clear = () => {
    setChosen(new Set());
    setProblem(undefined);
  };
  return (
    <Dialog title="Label" onClose={() => onDone()}>
      <div className="list">
        {own.map((one) => (
          <fieldset
            key={one.id}
            className="ticks"
            aria-label={own.length > 1 ? `Labels of ${one.name}` : "Labels"}
            disabled={isAny && !isOfChosen(one.labels)}
          >
            {own.length > 1 && (
              <h3>
                <bdi>{one.name}</bdi>
              </h3>
            )}
            {one.labels.map(({ id, name }) => (
              <Tick
                key={id}
                isOn={chosen.has(id)}
                isFirst={id === first?.id}
                onTick={() => tick(id)}
              >
                <bdi>{name}</bdi>
              </Tick>
            ))}
            {one.labels.length === 0 && <p className="quiet">You have no labels yet.</p>}
          </fieldset>
        ))}
      </div>
      <Problem says={problem} />
      <End
        onClear={first && clear}
        onDone={() => onDone(differ(chosen, labels) ? { labels: [...chosen] } : undefined)}
      />
    </Dialog>
  );
}

function Tick({
  isOn,
  isFirst,
  onTick,
  children,
}: {
  isOn: boolean;
  /** It gets the focus when the dialog opens. */
  isFirst: boolean;
  onTick: () => void;
  children: ReactNode;
}) {
  return (
    <label>
      <input
        type="checkbox"
        checked={isOn}
        data-first={isFirst ? true : undefined}
        onChange={onTick}
      />
      {children}
    </label>
  );
}

/** It is always there, as a screen reader says only what changes in it. */
function Problem({ says }: { says: string | undefined }) {
  return (
    <p className="wrong" role="alert">
      {says}
    </p>
  );
}

/** Only "Done" uses what was chosen. All other ways out of the dialog change nothing. */
const End = ({ onClear, onDone }: { onClear?: (() => void) | undefined; onDone: () => void }) => (
  <div className="end">
    {onClear && (
      <Button onPress={onClear} quiet>
        Clear
      </Button>
    )}
    <Button onPress={onDone}>Done</Button>
  </div>
);
