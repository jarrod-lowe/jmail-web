import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { DAY, ROW } from "./lists";
import { Button, Says } from "./parts";
import type { Done, Told } from "./session";

/** How long something can be undone for. */
const TIME_TO_UNDO = 10_000;

/** The row of places. Every one is always there, so that none is ever in another's spot. */
export function Boxes({
  here,
  day,
  canMoveTo,
  isOff = false,
  onMove,
}: {
  /** The place that the thread is in. */
  here: string | undefined;
  /** In short, the day that it waits for. */
  day?: string | undefined;
  canMoveTo: ReadonlySet<string>;
  /** It only shows, while a finger uncovers it. */
  isOff?: boolean;
  /** For a day, the user has still to say which. */
  onMove: (place: string) => void;
}) {
  return (
    <fieldset className="boxes to" aria-label="Move to" inert={isOff}>
      {ROW.map(({ id, name }) => {
        // In a thread that waits for a day, the button changes that.
        const can = (id !== here || id === DAY.id) && canMoveTo.has(id);
        return (
          // It can still get the focus, so that a screen reader finds where the thread is.
          <button key={id} type="button" aria-disabled={!can} onClick={() => can && onMove(id)}>
            <Icon name={id} />
            <span>{name}</span>
            {id === here && <small>{(id === DAY.id && day) || "Here"}</small>}
          </button>
        );
      })}
    </fieldset>
  );
}

/** Says what the user did, with a way to undo that. It goes away by itself, but not from under the user. */
export function DoneLine({
  done,
  onUndo,
  onEnd,
}: {
  done: Done;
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
        <Says told={done} />
      </p>
      {done.undo && <LineButton onPress={onUndo}>Undo</LineButton>}
    </div>
  );
}

/** Says what the user asked for and didn't happen. It stays until they close it, or do something else. */
export function ProblemLine({ problem, onClose }: { problem: Told; onClose: () => void }) {
  return (
    <div className="line">
      <p role="alert">
        <Says told={problem} />
      </p>
      <LineButton onPress={onClose}>Close</LineButton>
    </div>
  );
}

/** The page can't have the focus while there is a dialog over it. */
const heading = () =>
  document.querySelector<HTMLElement>("dialog[open] h2") ?? document.querySelector("h1");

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
