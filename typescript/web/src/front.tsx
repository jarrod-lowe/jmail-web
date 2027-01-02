import type { ReactNode } from "react";
import { Icon } from "./icons";
import { Boxes } from "./move";
import { Mark } from "./parts";
import type { Sliding } from "./swipe";

/** How much of a card is chosen. */
export type Ticked = "none" | "some" | "all";

/** What every card needs, whether it has one thread or several. */
export interface FrontNeeds {
  /** The card whose row of places is open, and the one that a finger slides. */
  moving: string | undefined;
  sliding: Sliding | undefined;
  canMoveTo: ReadonlySet<string>;
  /** No more can be chosen. */
  isFull: boolean;
  onToggle: (path: string) => void;
}

/** The classes of what has the front of a card in it, for what is done with it now. */
export function looksOf(
  path: string,
  { moving, sliding }: Pick<FrontNeeds, "moving" | "sliding">,
  isChoosing: boolean,
) {
  const slide = sliding?.path === path ? sliding : undefined;
  return [
    slide?.isLifted === false ? "sliding" : moving === path && "moving",
    slide?.isLifted && "gliding",
    isChoosing && "choosing",
  ];
}

/** The front of a card: the round letter, what it says, "Move", and the row of places that this opens. */
export function Front({
  path,
  name,
  chooses,
  moves,
  ticked,
  here,
  day,
  moving,
  sliding,
  canMoveTo,
  isFull,
  onChoose,
  onToggle,
  onMove,
  children,
}: FrontNeeds & {
  path: string;
  /** Who it is from. */
  name: string;
  /** What the letter and "Move" do, for a screen reader. */
  chooses: string;
  moves: string;
  /** Nothing if the user isn't choosing. */
  ticked: Ticked | undefined;
  /** The place that it is in. */
  here: string | undefined;
  /** In short, the day that it waits for. */
  day?: string | undefined;
  onChoose: () => void;
  onMove: (place: string) => void;
  /** What it says. */
  children: ReactNode;
}) {
  const isMoving = moving === path;
  const isTicked = ticked === "all" || ticked === "some";
  return (
    <>
      <div className="face">
        {/* While the user chooses, it lies over the whole card. */}
        <button
          type="button"
          className="pick"
          aria-label={chooses}
          aria-pressed={ticked === "some" ? "mixed" : ticked === "all"}
          aria-disabled={isFull && ticked !== "all"}
          onClick={onChoose}
        >
          {ticked ? (
            <span className={isTicked ? "mark ticked" : "mark empty"}>
              {isTicked && <Icon name={ticked === "all" ? "tick" : "some"} />}
            </span>
          ) : (
            <Mark name={name} />
          )}
        </button>
        {children}
        <button
          type="button"
          className="move"
          aria-expanded={isMoving}
          aria-label={moves}
          onClick={() => onToggle(path)}
        >
          <Icon name="move" />
          Move
        </button>
      </div>
      {(isMoving || sliding?.path === path) && (
        <Boxes here={here} day={day} canMoveTo={canMoveTo} isOff={!isMoving} onMove={onMove} />
      )}
    </>
  );
}
