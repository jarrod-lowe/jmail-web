import { Dialog } from "./dialog";
import { SHORTCUTS } from "./keys";

/** The list of keyboard shortcuts, with the switch that turns them on and off. */
export function Shortcuts({
  isOn,
  onTurn,
  onClose,
}: {
  isOn: boolean;
  onTurn: (isOn: boolean) => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={isOn}
        aria-label="Keyboard shortcuts"
        data-first
        onClick={() => onTurn(!isOn)}
      >
        <span className="track" />
        <span aria-hidden="true">{isOn ? "On" : "Off"}</span>
      </button>
      <dl className="keys">
        {SHORTCUTS.map(({ shows, says }) => (
          <div key={shows.join(" ")}>
            <dt>
              {shows.map((one) =>
                one === "then" ? <span key={one}>{one}</span> : <kbd key={one}>{one}</kbd>,
              )}
            </dt>
            <dd>{says}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
