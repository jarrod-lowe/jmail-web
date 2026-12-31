import { type RefObject, useEffect, useEffectEvent, useState } from "react";
import { flushSync } from "react-dom";

/** How far from the screen's sides a swipe has to start. The browser has its own there, to go back. */
const EDGE = 24;
/** How far a finger goes before it is a swipe or a scroll, and how far one can slip in a tap. */
const START = 8;
const SLIP = 12;
/** How much more sideways than up or down a swipe is. */
const SIDEWAYS = 1.3;
/** How much of the row has to be uncovered to open it, or covered to close it. */
const TO_OPEN = 0.35;
const TO_CLOSE = 0.25;
/** A flick does it too, from this speed in pixels each ms, and this far. */
const FAST = 0.45;
const FLICK = 24;
/** How long after a finger lifts the browser may still make a click of it. */
const LATE_CLICK = 400;

interface Gesture {
  id: number;
  row: HTMLElement;
  path: string;
  x: number;
  y: number;
  at: number;
  /** The place in an open row that the finger is on. */
  button: HTMLElement | null;
  canSlide: boolean;
  wasOpen: boolean;
  /** It is a tap, and only closes the row that is open. */
  onlyCloses: boolean;
  /** Set while the card follows the finger: the width of the row, and how much of it shows. */
  slide?: { width: number; shown: number };
}

/** The card that a finger slides, or that glides to its place once that has lifted. */
export interface Sliding {
  path: string;
  isLifted: boolean;
}

/**
 * Opens and closes a card's row of places with a finger or a pen, and does nothing else. A mouse isn't its business.
 * It listens on the document, as the list can be made again under the finger.
 */
export function useSwipe(
  list: RefObject<HTMLElement | null>,
  open: string | undefined,
  setOpen: (path: string | undefined) => void,
  /** A finger does nothing here for now. */
  isOff = false,
): Sliding | undefined {
  const [sliding, setSliding] = useState<Sliding>();
  const getOpen = useEffectEvent(() => open);
  const isNotUsed = useEffectEvent(() => isOff);

  useEffect(() => {
    let gesture: Gesture | undefined;
    let noClickUntil = 0;

    const down = (event: PointerEvent) => {
      if (!event.isPrimary) {
        return;
      }
      gesture = undefined;
      noClickUntil = 0;
      setSliding(undefined);
      const { target, clientX: x, clientY: y } = event;
      const row = target instanceof Element ? target.closest<HTMLElement>(".row") : null;
      const path = row?.querySelector("a.thread")?.getAttribute("href");
      if (isNotUsed() || event.pointerType === "mouse" || event.button !== 0 || !row || !path) {
        return;
      }
      if (!(target instanceof Element && list.current?.contains(row))) {
        return;
      }
      const now = getOpen();
      gesture = {
        id: event.pointerId,
        row,
        path,
        x,
        y,
        at: event.timeStamp,
        button: target.closest<HTMLElement>(".boxes button"),
        canSlide: x >= EDGE && x <= window.innerWidth - EDGE,
        wasOpen: now === path,
        onlyCloses: now !== undefined && !target.closest(".boxes, .move"),
      };
    };

    const move = (event: PointerEvent) => {
      if (event.pointerId !== gesture?.id || !gesture.canSlide) {
        return;
      }
      const { row, path, wasOpen, button } = gesture;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (!gesture.slide) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < (button ? SLIP : START)) {
          return;
        }
        const isSideways = Math.abs(dx) >= Math.abs(dy) * SIDEWAYS;
        // With text selected, the finger may be changing how much.
        if (!isSideways || (dx > 0 && !wasOpen) || getSelection()?.type === "Range") {
          gesture.canSlide = false;
          return;
        }
        // The row has to be there before it can be measured.
        flushSync(() => setSliding({ path, isLifted: false }));
        const width = row.querySelector<HTMLElement>(".boxes")?.offsetWidth ?? 0;
        gesture.slide = { width, shown: 0 };
      }
      const { slide } = gesture;
      slide.shown = Math.min(slide.width, Math.max(0, (wasOpen ? slide.width : 0) - dx));
      // The page's limits stop a style in the HTML, but not this. React leaves it alone.
      row.style.setProperty("--shown", `${slide.shown}px`);
    };

    const up = (event: PointerEvent) => {
      if (event.pointerId !== gesture?.id) {
        return;
      }
      const { row, path, x, y, at, button, wasOpen, onlyCloses, slide } = gesture;
      gesture = undefined;
      const isTap = !slide && Math.hypot(event.clientX - x, event.clientY - y) <= SLIP;
      if (slide) {
        const gone = slide.shown - (wasOpen ? slide.width : 0);
        const isFlick =
          Math.abs(gone) > FLICK && Math.abs(gone) / Math.max(1, event.timeStamp - at) > FAST;
        const isEnough = Math.abs(gone) > slide.width * (wasOpen ? TO_CLOSE : TO_OPEN);
        const isOpen = wasOpen !== (isFlick || isEnough);
        setSliding({ path, isLifted: true });
        // The thread may have gone meanwhile.
        setOpen(isOpen && row.isConnected ? path : undefined);
      } else if (isTap && button) {
        // Some phones drop the first tap after a flick, so this doesn't wait for the click.
        button.click();
      } else if (isTap && onlyCloses) {
        setOpen(undefined);
      }
      if (!isTap || button || onlyCloses) {
        noClickUntil = event.timeStamp + LATE_CLICK;
      }
    };

    const cancel = (event: PointerEvent) => {
      if (event.pointerId !== gesture?.id) {
        return;
      }
      if (gesture.slide) {
        setSliding({ path: gesture.path, isLifted: true });
      }
      gesture = undefined;
    };

    const click = (event: MouseEvent) => {
      if (event.timeStamp < noClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
      noClickUntil = 0;
    };

    // Before the others, as a press elsewhere closes the row that is open.
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cancel);
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      document.removeEventListener("click", click, true);
    };
  }, [list, setOpen]);

  // The row stays until the card has glided over it. The theme says how long that takes.
  useEffect(() => {
    if (!sliding?.isLifted) {
      return undefined;
    }
    let isOver = false;
    const glides = list.current?.querySelector(".gliding")?.getAnimations({ subtree: true }) ?? [];
    const end = async () => {
      await Promise.allSettled(glides.map(({ finished }) => finished));
      if (!isOver) {
        setSliding(undefined);
      }
    };
    void end();
    return () => {
      isOver = true;
    };
  }, [list, sliding]);

  return sliding;
}
