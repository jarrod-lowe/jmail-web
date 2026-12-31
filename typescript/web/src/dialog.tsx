import { type ReactNode, useEffectEvent, useId, useLayoutEffect, useRef } from "react";
import { Icon } from "./icons";

/**
 * A dialog over the page, which can't be used meanwhile. What has `data-first` gets the focus, and when the dialog goes
 * the focus is back where it was.
 */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const close = useEffectEvent(onClose);
  useLayoutEffect(() => {
    const own = box.current;
    if (!own) {
      return undefined;
    }
    const before = document.activeElement;
    const shut = () => close();
    // React has to take it off the page, so the browser may not do so by itself.
    const escape = (event: Event) => {
      event.preventDefault();
      close();
    };
    // What is around the dialog belongs to it too, and everything else in it is in `.sheet`.
    const press = ({ target }: Event) => {
      if (target === own) {
        close();
      }
    };
    own.addEventListener("cancel", escape);
    own.addEventListener("close", shut);
    own.addEventListener("click", press);
    own.showModal();
    own.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => {
      own.removeEventListener("cancel", escape);
      own.removeEventListener("close", shut);
      own.removeEventListener("click", press);
      own.close();
      const heir = before instanceof HTMLElement && before.isConnected ? before : null;
      (heir ?? document.querySelector("h1"))?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={box} aria-labelledby={heading}>
      <div className="sheet">
        <div className="top">
          <h2 id={heading} tabIndex={-1}>
            {title}
          </h2>
          <button type="button" aria-label="Close" title="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
