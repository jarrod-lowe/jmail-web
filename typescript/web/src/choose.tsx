import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { threadPath } from "./address";
import { Icon } from "./icons";
import { isFlagged } from "./labels";
import { QUIET } from "./lists";
import { Boxes } from "./move";
import { Deed } from "./parts";
import type { Chosen } from "./session";

/** How many threads core changes in one call. */
export const MOST_CHOSEN = 100;

/**
 * Which threads of a list are chosen, by their paths. `all` is what is in the list now. One that leaves it isn't chosen
 * any more, also if it comes back.
 */
export function useChoosing(all: Chosen[]) {
  const [paths, setPaths] = useState<ReadonlySet<string>>(new Set());
  const chosen = all.filter(({ at }) => paths.has(threadPath(at)));
  if (chosen.length < paths.size) {
    setPaths(new Set(chosen.map(({ at }) => threadPath(at))));
  }
  const isFull = chosen.length >= MOST_CHOSEN;
  return {
    chosen,
    /** Whether there can't be more. */
    isFull,
    /** Chooses the threads of a card, as many as there can be, or if all are chosen, none of them any more. */
    toggle: (card: string[]) => {
      const next = new Set(paths);
      const wasChosen = card.every((path) => next.has(path));
      for (const path of card) {
        if (wasChosen) {
          next.delete(path);
        } else if (next.size < MOST_CHOSEN) {
          next.add(path);
        }
      }
      setPaths(next);
    },
    /** Those that are chosen stay so, and then the newest come first. */
    chooseAll: () => {
      const next = new Set(paths);
      for (const { at } of all) {
        if (next.size < MOST_CHOSEN) {
          next.add(threadPath(at));
        }
      }
      setPaths(next);
    },
    end: useCallback(() => setPaths(new Set()), []),
  };
}

/** Why not all of a list is chosen though the user can choose no more of it, or nothing if that is clear. */
export function whyNotAll(chosen: number, all: number, more: boolean): string | undefined {
  if (chosen >= MOST_CHOSEN && (all > chosen || more)) {
    return `You can choose up to ${MOST_CHOSEN} at a time.`;
  }
  return chosen === all && more ? "There are older ones that aren’t chosen." : undefined;
}

/** What can be done with the chosen threads, at the bottom of the page. */
export function ChooseBar({
  chosen,
  all,
  more,
  day,
  canMoveTo,
  onAll,
  onEnd,
  onMove,
  onLabel,
  onFlag,
  onRead,
}: {
  chosen: Chosen[];
  /** How many threads the list has here. */
  all: number;
  /** Whether there are older ones that core hasn't given yet. */
  more: boolean;
  /** In short, the day that they all wait for. */
  day: string | undefined;
  canMoveTo: ReadonlySet<string>;
  onAll: () => void;
  onEnd: () => void;
  onMove: (place: string) => void;
  onLabel: () => void;
  onFlag: () => void;
  onRead: () => void;
}) {
  /** Whether the user went to the places, or came back. */
  const [went, setWent] = useState<{ isMoving: boolean }>();
  const isMoving = went?.isMoving ?? false;
  const box = useRef<HTMLElement>(null);
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      // What lies over the list closes first.
      const isUnder = document.querySelector('dialog[open], header [aria-expanded="true"]');
      if (event.key === "Escape" && !isUnder) {
        end();
      }
    };
    // Before the others, as what they close is still open then.
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, []);
  useLayoutEffect(() => {
    // What they pressed for that is gone.
    if (went) {
      box.current?.querySelector<HTMLElement>('.boxes button:not([aria-disabled="true"])')?.focus();
    }
  }, [went]);
  const places = new Set(chosen.map(({ thread }) => thread.place));
  const [here] = places.size === 1 ? places : [];
  const isAll = chosen.length === all || chosen.length >= MOST_CHOSEN;
  const why = whyNotAll(chosen.length, all, more);
  const isOn = chosen.every(({ thread }) => isFlagged(thread));
  const isRead = !chosen.some(({ thread }) => thread.unread);
  return (
    <section className="foot chooser" aria-label="Chosen threads" ref={box}>
      <div className="top">
        <strong>{chosen.length} chosen</strong>
        {isMoving ? (
          <button type="button" className="link" onClick={() => setWent({ isMoving: false })}>
            Back
          </button>
        ) : (
          <button
            type="button"
            className="link"
            aria-disabled={isAll}
            onClick={isAll ? undefined : onAll}
          >
            Choose all
          </button>
        )}
        <button type="button" className="stop" aria-label="Stop choosing" onClick={onEnd}>
          <Icon name="close" />
        </button>
      </div>
      {why !== undefined && <p className="quiet">{why}</p>}
      {isMoving ? (
        <Boxes here={here} day={day} canMoveTo={canMoveTo} onMove={onMove} />
      ) : (
        <fieldset className="boxes" aria-label="Do with the chosen threads">
          <Deed icon="move" onPress={() => setWent({ isMoving: true })}>
            Move
          </Deed>
          <Deed icon="tag" onPress={onLabel} opens>
            Label
          </Deed>
          <Deed icon="flag" onPress={onFlag}>
            {isOn ? "Unflag" : "Flag"}
          </Deed>
          <Deed icon="mail" onPress={onRead} name={isRead ? "Mark unread" : "Mark read"}>
            {isRead ? "Unread" : "Read"}
          </Deed>
          {QUIET.map(({ id, name }) => (
            <Deed
              key={id}
              icon={id}
              onPress={id !== here && canMoveTo.has(id) ? () => onMove(id) : undefined}
            >
              {name}
            </Deed>
          ))}
        </fieldset>
      )}
    </section>
  );
}
