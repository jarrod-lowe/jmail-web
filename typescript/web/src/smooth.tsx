import { Component, createRef, type ReactNode } from "react";

/** The side that a page comes in from. */
export type Side = "left" | "right";

/** The cards of the lists that show, and where each is on the screen, by the path of its thread. */
type Spots = Map<string, { row: HTMLElement; box: DOMRect }>;

/** How far outside the window a card can be and still be worth moving, as it may be on its way in or out. */
const NEAR = 200;

/**
 * Makes the cards in it show what changed. One that goes to another spot glides there, one that comes between the others
 * slides in, and one that leaves slides out and fades. What is moved are the cards themselves, so each can be pressed
 * all the while. The theme says how long it takes, and app.css gives it no time for somebody who wants less motion.
 */
export class Smooth extends Component<{ children: ReactNode }, object, Spots> {
  private readonly leaving = createRef<HTMLDivElement>();

  override getSnapshotBeforeUpdate(): Spots {
    return findCards();
  }

  override componentDidUpdate(_props: object, _state: object, before: Spots): void {
    const leaving = this.leaving.current;
    if (!leaving) {
      return;
    }
    const { transitionDuration, transitionTimingFunction: easing } = getComputedStyle(leaving);
    const duration = Number.parseFloat(transitionDuration) * 1_000;
    if (!(duration > 0)) {
      return;
    }
    const now = findCards();
    /** How far a card has to glide, or 0 if nobody would see it. */
    const shiftOf = (path: string) => {
      const was = before.get(path)?.box;
      const box = now.get(path)?.box;
      const by = was && box ? was.top - box.top : 0;
      return was && box && Math.abs(by) >= 1 && (isNear(was) || isNear(box)) ? by : 0;
    };
    /** The list that has a card further down which was there before. What comes after its last one is only older. */
    let list: HTMLElement | null = null;
    for (const [path, { row, box }] of [...now].toReversed()) {
      if (before.has(path)) {
        list = row.parentElement;
        // A card in another one goes along with it.
        const around = row.parentElement?.closest<HTMLElement>(".row")?.dataset["path"];
        const by = shiftOf(path) - (around === undefined ? 0 : shiftOf(around));
        if (Math.abs(by) >= 1) {
          // If it moves already, both boxes have that in them. So this is added to it, and the card doesn't jump.
          row.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], {
            duration,
            easing,
            composite: "add",
          });
        }
      } else if (row.parentElement === list && isNear(box)) {
        // This isn't added to anything, as a card that is all there can't have more of it.
        row.animate([{ opacity: 0, transform: "translateX(calc(-1 * var(--slide-card)))" }, {}], {
          duration,
          easing,
        });
      }
    }
    for (const [path, { row, box }] of before) {
      // One that is still in the list inside a card went with that whole list, as the card folded up, or left too.
      if (!now.has(path) && isNear(box) && !row.parentElement?.closest(".nest")) {
        leave(row, box, leaving, { duration, easing });
      }
    }
  }

  override render(): ReactNode {
    return (
      <>
        {this.props.children}
        {/* Outside the lists, so that nobody can press or find what isn't there any more. React puts nothing in it. */}
        <div className="leaving" ref={this.leaving} inert aria-hidden="true" />
      </>
    );
  }
}

function findCards(): Spots {
  const rows = document.querySelectorAll<HTMLElement>("main .row");
  return new Map(
    [...rows].map((row) => [row.dataset["path"] ?? "", { row, box: row.getBoundingClientRect() }]),
  );
}

const isNear = ({ top, bottom }: DOMRect) => bottom > -NEAR && top < window.innerHeight + NEAR;

/** Shows a card that is gone for a moment more, as a picture of what it was. */
function leave(
  row: HTMLElement,
  box: DOMRect,
  into: HTMLElement,
  how: KeyframeEffectOptions,
): void {
  const ghost = row.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) {
    return;
  }
  delete ghost.dataset["path"];
  const { top, left } = into.getBoundingClientRect();
  ghost.style.top = `${box.top - top}px`;
  ghost.style.left = `${box.left - left}px`;
  ghost.style.width = `${box.width}px`;
  ghost.style.height = `${box.height}px`;
  into.append(ghost);
  const fade = ghost.animate([{}, { opacity: 0, transform: "translateX(var(--slide-card))" }], {
    ...how,
    fill: "forwards",
  });
  fade.onfinish = () => ghost.remove();
}
