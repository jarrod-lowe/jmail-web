import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import {
  addStep,
  canAdd,
  canChoose,
  changeStep,
  changeText,
  choicesFor,
  comparedIn,
  comparisonsFor,
  type Draft,
  type DraftStep,
  dropStep,
  eachOf,
  gapsOf,
  isToName,
  LONGEST,
  type Mistake,
  mistakesIn,
  moveStep,
  ownIn,
  partOf,
  partsFor,
  type Step,
  toCheck,
  type Value,
  valuesOver,
  withArg,
  withHow,
  withOwn,
  withoutArg,
  withPart,
  withRef,
  withValues,
} from "./draft";
import { Icon } from "./icons";
import { StepSays } from "./offer";
import { Button, Ways } from "./parts";
import { type Given, lineOf, namedIn, nameOf, type Sort, sortOf, UNKNOWN, valueOf } from "./words";

/** In a step that is open, its first field, or what closes it if it has none. In another, the line that opens it. */
export const inStep = (key: number) => `[data-step="${key}"] :is(.step, select, input, .close)`;
const ADD = ".adds button, .do .btn";

interface Editing {
  draft: Draft;
  given: Given;
  onChange: (become: (draft: Draft) => Draft) => void;
  /** Gives something in the card the focus, by its selector, once it is there. `top` is where it was on the screen. */
  onFocus: (what: string, top?: number) => void;
  /** Has a screen reader say something. */
  onSay: (says: string) => void;
}

/** A rule that the user is changing. Its steps are lines, and one at a time opens to its fields. */
export function Editor({
  place,
  onSave,
  onCancel,
  ...editing
}: Editing & {
  /** What moves it, if it is a new one. */
  place?: ComponentProps<typeof Ways> | undefined;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { draft, given, onChange, onFocus } = editing;
  const { steps, isSaving, problem, name, description } = draft;
  const { limits, steps: forms } = given.names;
  const wrong = mistakesIn(draft, given);
  const of = (step: Mistake["step"]) => wrong.filter((one) => one.step === step);
  const goTo = ([first]: Mistake[]) => {
    if (first) {
      onFocus(
        typeof first.step === "number"
          ? inStep(first.step)
          : first.step === undefined
            ? ADD
            : `[name="${first.step}"]`,
      );
    }
  };
  const wasSaving = useRef(isSaving);
  const answered = useEffectEvent(() => goTo(wrong));
  useEffect(() => {
    if (wasSaving.current && !isSaving) {
      answered();
    }
    wasSaving.current = isSaving;
  });

  const save = () => {
    const gaps = gapsOf(draft, given);
    if (gaps.length > 0) {
      onChange((now) => ({ ...now, isTried: true, problem: undefined }));
      goTo(gaps);
    } else if (!isSaving) {
      onSave();
    }
  };
  const isFull = steps.length >= limits.steps;
  const number = wrong.length;
  return (
    <>
      {/* What is on its way to core can't change any more. */}
      <div className="editor" inert={isSaving}>
        <Written label="Name" mistakes={of("name")}>
          {(more) => (
            <input
              {...more}
              name="name"
              maxLength={LONGEST.name}
              autoComplete="off"
              value={name}
              onChange={({ target }) => onChange((now) => changeText(now, "name", target.value))}
            />
          )}
        </Written>
        <Written label="Description" mistakes={of("description")}>
          {(more) => (
            <textarea
              {...more}
              name="description"
              rows={1}
              maxLength={LONGEST.description}
              placeholder="Why the rule is there, if you like"
              value={description}
              onChange={({ target }) =>
                onChange((now) => changeText(now, "description", target.value))
              }
            />
          )}
        </Written>
        {steps.length > 0 && (
          <ol>
            {steps.map((one, nth) => (
              <StepLine key={one.key} {...editing} one={one} nth={nth} mistakes={of(one.key)} />
            ))}
          </ol>
        )}
        <Wrong mistakes={of(undefined)} />
        {isFull ? (
          <p className="quiet">A rule can have up to {limits.steps} steps.</p>
        ) : (
          <div className="adds">
            {forms
              .filter(({ id }) => canAdd(id))
              .map(({ id, name: called }) => (
                <button
                  key={id}
                  type="button"
                  aria-label={`Add a step: ${called}`}
                  onClick={() => {
                    onChange((now) => addStep(now, id));
                    onFocus(inStep(draft.next));
                  }}
                >
                  <Icon name="plus" />
                  {called}
                </button>
              ))}
          </div>
        )}
      </div>
      <p className="wrong" role="alert">
        {problem ??
          (number > 0 && draft.isTried
            ? `${number} ${number === 1 ? "thing needs" : "things need"} fixing first.`
            : "")}
      </p>
      <div className="do">
        <button type="button" className="btn" aria-disabled={isSaving} onClick={save}>
          {isSaving ? "Saving…" : "Save"}
        </button>
        {place && !isSaving && <Ways {...place} />}
        {!isSaving && (
          <Button onPress={onCancel} quiet>
            Cancel
          </Button>
        )}
      </div>
    </>
  );
}

/** What a field gets, so that a screen reader says what is wrong with it. */
interface Field {
  id: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

/** Something that the user writes, under its name. */
function Written({
  label,
  mistakes,
  children,
}: {
  label: string;
  mistakes: Mistake[];
  children: (field: Field) => ReactNode;
}) {
  const id = useId();
  const isWrong = mistakes.length > 0;
  return (
    <div className="written">
      <label htmlFor={id}>{label}</label>
      {children({ id, ...(isWrong && { "aria-invalid": true, "aria-describedby": `${id}-why` }) })}
      <Wrong id={`${id}-why`} mistakes={mistakes} />
    </div>
  );
}

const Wrong = ({ mistakes, id }: { mistakes: Mistake[]; id?: string }) =>
  mistakes.length > 0 && (
    <div id={id}>
      {mistakes.map(({ says }) => (
        <p key={says} className="wrong">
          <bdi>{says}</bdi>
        </p>
      ))}
    </div>
  );

/** A step: a line that opens, or its fields. */
function StepLine({
  draft: { steps, open },
  given,
  one: { key, step },
  nth,
  mistakes,
  onChange,
  onFocus,
  onSay,
}: Editing & { one: DraftStep; nth: number; mistakes: Mistake[] }) {
  const why = useId();
  const { kind, parts } = lineOf(step, given);
  const number = nth + 1;
  const isWrong = mistakes.length > 0;
  const openAt = (at: number | undefined) => {
    onChange((now) => ({ ...now, open: at }));
    onFocus(inStep(key));
  };
  if (open !== key) {
    return (
      <li data-step={key}>
        <button
          type="button"
          className="step"
          aria-expanded={false}
          aria-describedby={isWrong ? why : undefined}
          onClick={() => openAt(key)}
        >
          <span className="nth">{number}</span>
          <span className="kind">{kind}</span>
          <StepSays parts={parts} />
        </button>
        <Wrong id={why} mistakes={mistakes} />
      </li>
    );
  }
  const move = (way: "up" | "down", button: HTMLElement) => {
    onChange((now) => moveStep(now, key, way));
    onSay(`Step ${number} is now step ${way === "up" ? nth : nth + 2} of ${steps.length}`);
    onFocus(`[data-step="${key}"] .${way}`, button.getBoundingClientRect().top);
  };
  const drop = () => {
    const heir = steps[nth + 1] ?? steps[nth - 1];
    onChange((now) => dropStep(now, key));
    onSay(`Deleted step ${number}`);
    onFocus(heir ? inStep(heir.key) : ADD);
  };
  const ways = [
    { way: "up", isEnd: nth === 0 },
    { way: "down", isEnd: nth === steps.length - 1 },
  ] as const;
  return (
    <li data-step={key} className="step-open">
      <div className="step-head">
        <span className="nth">{number}</span>
        <span className="kind">{kind}</span>
        {ways.map(({ way, isEnd }) => (
          <button
            key={way}
            type="button"
            className={`tool ${way}`}
            aria-label={`Move step ${number} ${way}`}
            title={`Move ${way}`}
            aria-disabled={isEnd}
            onClick={({ currentTarget }) => !isEnd && move(way, currentTarget)}
          >
            <Icon name={way} />
          </button>
        ))}
        <button
          type="button"
          className="tool"
          aria-label={`Delete step ${number}`}
          title="Delete"
          onClick={drop}
        >
          <Icon name="trash" />
        </button>
      </div>
      <Fields
        step={step}
        given={given}
        values={valuesOver(
          steps.map((other) => other.step),
          nth,
          given,
        )}
        onStep={(next) => onChange((now) => changeStep(now, key, next))}
        onArg={(arg) =>
          onFocus(`[data-step="${key}"] [data-arg="${arg}"] :is(select, input, .add-own)`)
        }
      />
      <Wrong mistakes={mistakes} />
      <button type="button" className="link close" aria-expanded onClick={() => openAt(undefined)}>
        Close this step
      </button>
    </li>
  );
}

interface StepFields {
  step: Step;
  given: Given;
  /** What the steps above give. */
  values: Value[];
  onStep: (step: Step) => void;
  /** Gives the field for this argument the focus. That for none is the one that sets another. */
  onArg: (key: string) => void;
}

/** What can be set in a step. What the app doesn't know shows as it is, and stays so. */
function Fields(fields: StepFields) {
  const { step, given } = fields;
  if (step.if) {
    return <IfFields {...fields} />;
  }
  if (typeof step.run === "string" || typeof step.do === "string") {
    return <PartFields {...fields} />;
  }
  return <StepSays parts={lineOf(step, given).parts} />;
}

/** A module or an action, with what it takes. */
function PartFields({ step, given, values, onStep, onArg }: StepFields) {
  const form = step.run === undefined ? "do" : "run";
  const id = step.run ?? step.do ?? "";
  const part = partOf(step, given);
  const parts = partsFor(form, given);
  const { args = {} } = step;
  const takes = part?.takes ?? [];
  const spare = takes.filter(({ key, needed }) => !needed && !(key in args));
  /** Those that nobody knows. */
  const others = Object.keys(part && !part.takesOwn ? args : {}).filter(
    (key) => !takes.some((one) => one.key === key),
  );
  const options = parts.map((one): Option => [one.id, one.name]);
  // One that the event doesn't have, or that nobody knows.
  const isListed = id === "" || parts.some((one) => one.id === id);
  return (
    <div className="fields">
      <Line label={form === "run" ? "module" : "action"} about={part?.about}>
        {(field) => (
          <Choose
            field={field}
            value={id}
            options={isListed ? options : [[id, part?.name ?? UNKNOWN], ...options]}
            onChoose={(chosen) => onStep(withPart(step, String(chosen), values, given))}
          />
        )}
      </Line>
      {takes
        .filter(({ key, needed }) => needed || key in args)
        .map((sort) => (
          // Another module can take something else under the same name.
          <Line key={`${id} ${sort.key}`} arg={sort.key} label={sort.name}>
            {(field) => (
              <>
                <Arg
                  field={field}
                  sort={sort}
                  value={args[sort.key]}
                  given={given}
                  values={values}
                  onValue={(value) => onStep(withArg(step, sort.key, value))}
                />
                {!sort.needed && (
                  <button
                    type="button"
                    className="tool"
                    aria-label={`Leave out: ${sort.name}`}
                    title="Leave out"
                    onClick={() => {
                      onStep(withoutArg(step, sort.key));
                      onArg("");
                    }}
                  >
                    <Icon name="close" />
                  </button>
                )}
              </>
            )}
          </Line>
        ))}
      {part?.takesOwn && (
        <OwnFields
          // Another action has others.
          key={id}
          own={part.takesOwn}
          {...{ step, given, values, onStep, onArg }}
        />
      )}
      {others.map((key) => (
        <p key={key} className="fixed">
          <bdi>{argOf(step, key, given)}</bdi>
        </p>
      ))}
      {spare.length > 0 && (
        <Line arg="" label="also set">
          {(field) => (
            <Choose
              field={field}
              value={undefined}
              options={spare.map(({ key, name }): Option => [key, name])}
              onChoose={(key) => {
                onStep(withArg(step, String(key), undefined));
                onArg(String(key));
              }}
            />
          )}
        </Line>
      )}
    </div>
  );
}

/** The values that the rule names itself, each with what it is, and a button to add one. */
function OwnFields({
  own: { kind, most },
  step,
  given,
  values,
  onStep,
  onArg,
}: StepFields & { own: { kind: string; most: number } }) {
  const all = ownIn(step, given);
  const change = (next: [name: string, value: unknown][]) => onStep(withOwn(step, next, given));
  return (
    <>
      {all.map(([name, value], nth) => (
        // Its name is what the user changes, so it can't tell one from another.
        <fieldset key={nth} aria-label={name || "New value"} className="fields">
          <Line arg={`own ${nth}`} label="name">
            {(field) => (
              <>
                <OwnName
                  field={field}
                  name={name}
                  names={given.own}
                  onName={(text) => change(all.with(nth, [text, value]))}
                />
                <button
                  type="button"
                  className="tool"
                  aria-label={`Take out: ${name || "New value"}`}
                  title="Take out"
                  onClick={() => {
                    change(all.toSpliced(nth, 1));
                    onArg("own");
                  }}
                >
                  <Icon name="close" />
                </button>
              </>
            )}
          </Line>
          <Line label="value">
            {(field) => (
              <Arg
                // One that is taken out leaves its place to the next, and the text that is being written with it.
                key={`${all.length} ${nth}`}
                field={field}
                sort={{ key: name, name: name || "New value", kind }}
                value={value}
                given={given}
                values={values}
                onValue={(next) => change(all.with(nth, [name, next]))}
              />
            )}
          </Line>
        </fieldset>
      ))}
      {all.length < most && (
        <div data-arg="own" className="adds">
          <button
            type="button"
            className="add-own"
            onClick={() => {
              change([...all, ["", undefined]]);
              onArg(`own ${all.length}`);
            }}
          >
            <Icon name="plus" />A value of its own
          </button>
        </div>
      )}
    </>
  );
}

/** The name that a rule gives a value, or that it asks for one by. `names` are some to choose from. */
function OwnName({
  field,
  label,
  name,
  names,
  onName,
}: {
  field: Field;
  label?: string;
  name: string;
  names?: string[] | undefined;
  onName: (name: string) => void;
}) {
  const list = useId();
  return (
    <>
      <input
        {...field}
        aria-label={label}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={LONGEST.ownName}
        list={names && list}
        value={name}
        onChange={({ target }) => onName(target.value.trim())}
      />
      {names && (
        <datalist id={list}>
          {names.map((one) => (
            <option key={one}>{one}</option>
          ))}
        </datalist>
      )}
    </>
  );
}

/** What the line of the step says of one argument that the app doesn't know. */
function argOf(step: Step, key: string, given: Given): string {
  const { parts } = lineOf({ ...step, args: { [key]: step.args?.[key] } }, given);
  return parts
    .slice(1)
    .map(({ text }) => text)
    .join("")
    .trim();
}

/** What an argument is: something to pick, a value from above, or something that the user writes. */
function Arg({
  field,
  sort,
  value,
  given,
  values,
  onValue,
}: {
  field: Field;
  sort: Sort;
  value: unknown;
  given: Given;
  values: Value[];
  onValue: (value: unknown) => void;
}) {
  const { fixed, refs, typed: can } = choicesFor(sort, values, given);
  /** Which of the two the user writes, where either can be. */
  const [either, setEither] = useState<Typed>(typeof value === "number" ? "number" : "text");
  const typed = can === "any" ? either : can;
  const says = (one: unknown) => valueOf(one, sort, given);
  if (!canChoose(sort, given)) {
    return <span className="fixed">{says(value)}</span>;
  }
  const isTyped = typeof value === "string" || typeof value === "number";
  const isOnly = refs.length === 0 && fixed.length === 0;
  const isOwn = typed !== undefined && (isTyped || isOnly);
  const write = typed && (
    <Type
      key={typed}
      field={isOnly ? field : { ...field, id: `${field.id}-own` }}
      label={isOnly ? undefined : `${sort.name}, written here`}
      value={isTyped ? value : ""}
      typed={typed}
      most={given.names.limits.text}
      onType={onValue}
    />
  );
  if (typed && isOnly && (isTyped || value === undefined)) {
    return write;
  }
  return (
    <div className="stack">
      <Choose
        field={field}
        value={isOwn ? (can === "any" ? typed : WRITE) : value}
        says={says}
        options={[
          ...(can === "any" ? EITHER : typed ? [[WRITE, "Written here"] satisfies Option] : []),
          ...fixed.map((one): Option => [one, says(one)]),
        ]}
        refs={refs.map((ref): Option => [{ ref }, optionOf(ref, given)])}
        onChoose={(chosen) => {
          if (chosen === "text" || chosen === "number") {
            setEither(chosen);
          }
          // Where the user can write, a string only says what sort is written. Elsewhere it is one of the set choices.
          onValue(typed && typeof chosen === "string" ? "" : chosen);
        }}
      />
      {isOwn && write}
    </div>
  );
}

/** What an `if` checks, and how. */
function IfFields({ step, given, values, onStep }: StepFields) {
  const [ref, how] = step.if ?? [];
  const isOpen = ref === "";
  const sort = typeof ref === "string" ? sortOf(ref, given) : undefined;
  const compares = given.names.comparisons.find(({ id }) => id === how);
  const compared = comparedIn(step);
  const isNamed = typeof ref === "string" && namedIn(ref, given) !== undefined;
  const choices = toCheck(values, given).map((one): Option => [
    { ref: one.ref },
    optionOf(one.ref, given),
  ]);
  return (
    <div className="fields">
      <Line label="value" about={sort?.about}>
        {(field) => (
          <Choose
            field={field}
            value={isOpen ? undefined : { ref }}
            says={() => nameOf(String(ref), given)}
            options={choices}
            onChoose={(chosen) => onStep(withRef(step, refOf(chosen) ?? "", values, given))}
          />
        )}
      </Line>
      {!isOpen && sort && (
        <Line label="compare">
          {(field) => (
            <Choose
              field={field}
              value={how}
              says={() => compares?.name ?? UNKNOWN}
              options={comparisonsFor(sort, given).map(({ id, name }): Option => [id, name])}
              onChoose={(chosen) => onStep(withHow(step, String(chosen), given))}
            />
          )}
        </Line>
      )}
      {sort && compared && (
        <Compared
          // What was being written for another value has nothing to do with this one.
          key={keyOf(isNamed ? sort.kind : ref)}
          sort={eachOf(sort, given)}
          compared={compared}
          given={given}
          values={values}
          onValues={(next) => onStep(withValues(step, next))}
        />
      )}
    </div>
  );
}

/** The user isn't writing a value to compare with. */
const NOTHING = { text: "", isLast: false };

/** All that an `if` compares with. Any one of them is enough. */
function Compared({
  sort,
  compared,
  given,
  values,
  onValues,
}: {
  sort: Sort;
  compared: unknown[];
  given: Given;
  values: Value[];
  onValues: (values: unknown[]) => void;
}) {
  const { fixed, refs: fromAbove, typed: can } = choicesFor(sort, values, given);
  // The name of one to compare with can only be chosen.
  const refs = fromAbove.filter((ref) => !isToName(ref));
  const last = compared.at(-1);
  /** Which of the two the user writes, where either can be. */
  const [either, setEither] = useState<Typed>(Number.isNaN(last) ? "number" : "text");
  const typed = can === "any" ? either : can;
  /**
   * What the user is writing. If that is another value, it is already the last one, so Save never misses it. So is what isn't
   * the number that it has to be, which is still here after the step was closed. Where a text can be too, it is NaN.
   */
  const [{ text, isLast }, setOwn] = useState(() =>
    typed === "number" && (typeof last === "string" || Number.isNaN(last))
      ? { text: String(last), isLast: true }
      : NOTHING,
  );
  const held = isLast ? compared.slice(0, -1) : compared;
  const says = (one: unknown) => valueOf(one, sort, given);
  const options = (all: unknown[]) =>
    all.filter((one) => !has(compared, one)).map((one): Option => [one, says(one)]);
  const from = options(refs.map((ref) => ({ ref })));
  const add = (one: unknown) => {
    setOwn(NOTHING);
    onValues([...(isNoValue(text, typed) ? held : compared), one]);
  };
  const or = can === "any" ? "Or something else" : "Or from a step above";
  const box = useRef<HTMLDivElement>(null);
  const isFull = held.length >= given.names.limits.values;
  // Yes or no: both would say nothing, so another takes the place of the one that is there.
  const isOne = !typed && fixed.includes(true) && compared.length <= 1;
  if (!canChoose(sort, given)) {
    return (
      <Line label="any of">
        {() => <span className="fixed">{compared.map(says).join(", ") || "…"}</span>}
      </Line>
    );
  }
  if (isOne) {
    return (
      <Line label="with">
        {(field) => (
          <Choose
            field={field}
            value={compared[0]}
            says={says}
            options={fixed.map((one): Option => [one, says(one)])}
            refs={refs.map((ref): Option => [{ ref }, says({ ref })])}
            onChoose={(chosen) => onValues([chosen])}
          />
        )}
      </Line>
    );
  }
  return (
    <Line label="any of">
      {(field) => (
        <div className="values" ref={box}>
          {held.map((one, nth) => (
            <span key={keyOf(one)} className="picked">
              <bdi>{says(one)}</bdi>
              <button
                type="button"
                className="tool"
                aria-label={`Take out: ${says(one)}`}
                title="Take out"
                onClick={() => {
                  onValues(compared.filter((_, other) => other !== nth));
                  // Its own button goes with it.
                  box.current?.querySelector<HTMLElement>("input, select")?.focus();
                }}
              >
                <Icon name="close" />
              </button>
            </span>
          ))}
          {typed && !isFull && (
            <Type
              field={field}
              value={text}
              typed={typed}
              most={given.names.limits.text}
              placeholder={`${can === "any" ? `A ${typed}` : held.length > 0 ? "Another" : "Write one"}, then Enter`}
              onText={(next) => {
                const wrong = can === "any" ? Number.NaN : next;
                const now = isNoValue(next, typed) ? wrong : written(next, typed);
                const isNew = now !== undefined && !has(held, now);
                setOwn({ text: next, isLast: isNew });
                onValues(isNew ? [...held, now] : held);
              }}
              onEnter={() => written(text, typed) !== undefined && setOwn(NOTHING)}
            />
          )}
          {(fixed.length > 0 || from.length > 0) && !isFull && (
            <Choose
              field={typed ? { ...field, id: `${field.id}-from` } : field}
              label={typed ? or : undefined}
              value={undefined}
              empty={typed ? `${or}…` : held.length > 0 ? "Another…" : "Choose…"}
              options={[
                ...(can === "any" ? EITHER.filter(([one]) => one !== typed) : []),
                ...options(fixed),
              ]}
              refs={from}
              onChoose={(chosen) => {
                if (chosen === "text" || chosen === "number") {
                  setEither(chosen);
                  setOwn(NOTHING);
                  onValues(compared.filter((one) => !Number.isNaN(one)));
                } else {
                  add(chosen);
                }
              }}
            />
          )}
          {isFull && <p className="quiet">These are as many as there can be.</p>}
        </div>
      )}
    </Line>
  );
}

/** Stands for what the user writes themselves, among what they can pick. */
const WRITE = "write";

type Typed = "text" | "number";
/** The same, where a text can be, and also a number. */
const EITHER: Option[] = [
  ["text", "Text, written here"],
  ["number", "A number, written here"],
];

/**
 * What a text that the user writes is as a value, if it is one. The spaces around it go: nobody sees them, a phone's keyboard
 * adds them, and core would never find an address or a domain that has one.
 */
function written(text: string, typed: "text" | "number"): string | number | undefined {
  const own = text.trim();
  if (own === "" || typed === "text") {
    return own || undefined;
  }
  return Number.isFinite(Number(own)) ? Number(own) : undefined;
}

const isNoValue = (text: string, typed: "text" | "number" | undefined) =>
  typed !== undefined && text.trim() !== "" && written(text, typed) === undefined;

/** A field in which the user writes a text or a number. */
function Type({
  field,
  label,
  value,
  typed,
  most,
  placeholder,
  onType,
  onText,
  onEnter,
}: {
  field: Field;
  label?: string | undefined;
  value: string | number;
  typed: "text" | "number";
  most: number;
  placeholder?: string;
  /** Gets what it says, or "" if that is nothing. */
  onType?: (value: string | number) => void;
  onText?: (text: string) => void;
  onEnter?: () => void;
}) {
  /** What is written, which may not be a number yet. */
  const [text, setText] = useState(String(value));
  const shown = onText ? String(value) : text;
  const isNoNumber = isNoValue(shown, typed);
  return (
    <>
      <input
        {...field}
        aria-label={label}
        aria-invalid={isNoNumber || undefined}
        inputMode={typed === "number" ? "decimal" : undefined}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={most}
        placeholder={placeholder}
        value={shown}
        onChange={({ target }) => {
          setText(target.value);
          onText?.(target.value);
          onType?.(written(target.value, typed) ?? "");
        }}
        onKeyDown={({ key }) => key === "Enter" && onEnter?.()}
      />
      {isNoNumber && (
        <p className="wrong" role="alert">
          That isn’t a number.
        </p>
      )}
    </>
  );
}

const has = (list: unknown[], one: unknown) => list.some((other) => keyOf(other) === keyOf(one));

/** Something to pick, and what it is called. */
type Option = [value: unknown, name: string];
const keyOf = (value: unknown) => JSON.stringify(value) ?? "";

const refOf = (value: unknown): string | undefined =>
  typeof value === "object" && value !== null && "ref" in value && typeof value.ref === "string"
    ? value.ref
    : undefined;

/** What a value from above is called in a list. The last of those that a rule named is for another name. */
const optionOf = (ref: string, given: Given) =>
  isToName(ref) ? nameOf(ref, given).replace(/…$/, "another name…") : nameOf(ref, given);

/** A list to pick from. What is chosen now is in it, even if nobody could choose it any more. */
function Choose({
  field,
  label,
  value,
  says,
  empty = "Choose…",
  options,
  refs = [],
  onChoose,
}: {
  field: Field;
  label?: string | undefined;
  value: unknown;
  /** What the one that is chosen now is called. */
  says?: (value: unknown) => string;
  empty?: string;
  options: Option[];
  /** Those from the steps above. */
  refs?: Option[];
  onChoose: (value: unknown) => void;
}) {
  const isOpen = value === undefined || value === "";
  const all = [...options, ...refs];
  /** The user is writing a name, which can be one of the list on the way to another. */
  const [isNaming, setNaming] = useState(false);
  const ref = refOf(value);
  const isIn = all.some(([one]) => keyOf(one) === keyOf(value));
  const toName = all.find(([one]) => {
    const start = refOf(one) ?? "";
    return isToName(start) && ref?.startsWith(start) === true;
  })?.[0];
  const named = isNaming || !isIn || keyOf(toName) === keyOf(value) ? refOf(toName) : undefined;
  const now = isOpen ? "" : keyOf(named === undefined ? value : toName);
  const isThere = isOpen || all.some(([one]) => keyOf(one) === now);
  const draw = (some: Option[]) =>
    some.map(([one, name]) => (
      <option key={keyOf(one)} value={keyOf(one)}>
        {name}
      </option>
    ));
  const list = (
    <select
      {...field}
      aria-label={label}
      value={now}
      onChange={({ target }) => {
        const chosen = all.find(([one]) => keyOf(one) === target.value);
        if (chosen) {
          setNaming(false);
          onChoose(chosen[0]);
        }
      }}
    >
      {isOpen && <option value="">{empty}</option>}
      {!isThere && <option value={now}>{says?.(value) ?? UNKNOWN}</option>}
      {draw(options)}
      {refs.length > 0 && <optgroup label="From a step above">{draw(refs)}</optgroup>}
    </select>
  );
  // Only where there can be a name, so that the list stays the same one when its field comes.
  return all.some(([one]) => isToName(refOf(one) ?? "")) ? (
    <div className="stack">
      {list}
      {named !== undefined && (
        <OwnName
          field={{ id: `${field.id}-name` }}
          label="Name of the value"
          name={ref?.slice(named.length) ?? ""}
          onName={(name) => {
            setNaming(true);
            onChoose({ ref: `${named}${name}` });
          }}
        />
      )}
    </div>
  ) : (
    list
  );
}

/** One thing in a step, beside its name. */
function Line({
  label,
  arg,
  about,
  children,
}: {
  label: string;
  /** The argument that it is for. */
  arg?: string;
  /** What core says of it. */
  about?: string | undefined;
  children: (field: Field) => ReactNode;
}) {
  const id = useId();
  const more = about === undefined ? {} : { "aria-describedby": `${id}-about` };
  return (
    <div className="set" data-arg={arg}>
      <label htmlFor={id}>
        <bdi>{label}</bdi>
      </label>
      <div className="with">{children({ id, ...more })}</div>
      {about !== undefined && (
        <p id={`${id}-about`} className="quiet">
          {about}
        </p>
      )}
    </div>
  );
}
