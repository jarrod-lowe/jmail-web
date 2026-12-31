import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { ROW } from "./lists";
import { Button, Subject } from "./parts";
import type { Moved, Told } from "./session";

/** How long a move can be undone for. */
const TIME_TO_UNDO = 10_000;

/** The row of places. Every one is always there, so that none is ever in another's spot. */
export function Boxes({
  here,
  canMoveTo,
  isOff = false,
  onMove,
}: {
  /** The place that the thread is in. */
  here: string | undefined;
  canMoveTo: ReadonlySet<string>;
  /** It only shows, while a finger uncovers it. */
  isOff?: boolean;
  onMove: (place: string) => void;
}) {
  return (
    <fieldset className="boxes" aria-label="Move to" inert={isOff}>
      {ROW.map(({ id, name }) => {
        const can = id !== here && canMoveTo.has(id);
        return (
          // It can still get the focus, so that a screen reader finds where the thread is.
          <button key={id} type="button" aria-disabled={!can} onClick={() => can && onMove(id)}>
            <Icon name={id} />
            <span>{name}</span>
            {id === here && <small>Here</small>}
          </button>
        );
      })}
    </fieldset>
  );
}

/** Says where a thread went, with a way to undo that. It goes away by itself, but not from under the user. */
export function MovedLine({
  moved: { says, subject, canUndo },
  onUndo,
  onEnd,
}: {
  moved: Moved;
  onUndo: () => void;
  onEnd: () => void;
}) {
  const [pointer, setPointer] = useState(false);
  const [focus, setFocus] = useState(false);
  const held = pointer || focus;
  useEffect(() => {
    if (held) {
      return undefined;
    }
    const clock = setTimeout(onEnd, TIME_TO_UNDO);
    return () => clearTimeout(clock);
  }, [held, onEnd]);
  return (
    <div
      className="line"
      // A finger that was lifted isn't there any more, though the browser may not say so.
      onPointerEnter={({ pointerType }) => setPointer(pointerType !== "touch")}
      onPointerLeave={() => setPointer(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
    >
      <p>
        {says}: <Subject text={subject} />
      </p>
      {canUndo && <LineButton onPress={onUndo}>Undo</LineButton>}
    </div>
  );
}

/** Says what the user asked for and didn't happen. It stays until they close it, or do something else. */
export function ProblemLine({
  problem: { says, subject },
  onClose,
}: {
  problem: Told;
  onClose: () => void;
}) {
  return (
    <div className="line">
      <p role="alert">
        {says}
        {subject !== undefined && (
          <>
            : <Subject text={subject} />
          </>
        )}
      </p>
      <LineButton onPress={onClose}>Close</LineButton>
    </div>
  );
}

const heading = () => document.querySelector("h1");

/** The only thing in a notice that can be pressed. `heir` gets the focus if the button goes while it has it. */
export function LineButton({
  onPress,
  heir = heading,
  children,
}: {
  onPress: () => void;
  heir?: () => HTMLElement | null | undefined;
  children: ReactNode;
}) {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const own = box.current;
    return () => {
      // The focus would be nowhere.
      if (own?.contains(document.activeElement)) {
        heir()?.focus({ preventScroll: true });
      }
    };
  }, [heir]);
  return (
    <span ref={box}>
      <Button onPress={onPress} quiet>
        {children}
      </Button>
    </span>
  );
}
