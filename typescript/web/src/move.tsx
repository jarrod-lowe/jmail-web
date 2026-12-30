import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { ROW } from "./lists";
import { Button, Subject } from "./parts";
import type { Moved } from "./session";

/** How long a move can be undone for. */
const TIME_TO_UNDO = 10_000;

/** The row of places. Every one is always there, so that none is ever in another's spot. */
export function Boxes({
  here,
  canMoveTo,
  onMove,
}: {
  /** The place that the thread is in. */
  here: string | undefined;
  canMoveTo: ReadonlySet<string>;
  onMove: (place: string) => void;
}) {
  return (
    <fieldset className="boxes" aria-label="Move to">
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
    <div className="moved">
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
        {canUndo && <Undo onUndo={onUndo} />}
      </div>
    </div>
  );
}

function Undo({ onUndo }: { onUndo: () => void }) {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const own = box.current;
    return () => {
      // The focus would be nowhere.
      if (own?.contains(document.activeElement)) {
        document.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
      }
    };
  }, []);
  return (
    <span ref={box}>
      <Button onPress={onUndo} quiet>
        Undo
      </Button>
    </span>
  );
}
