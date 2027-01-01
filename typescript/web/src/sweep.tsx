import { type MouseEvent, useEffect, useId } from "react";
import type { BatchNow } from "./batches";
import { Icon } from "./icons";
import { type List, ROW, WAITING } from "./lists";
import { Actions, Link, OlderButton } from "./parts";
import type { Older } from "./session";

const these = (number: number) => (number === 1 ? "this one" : `these ${number}`);

/** What comes before the cards of a batch. The line gets the focus when the batch has come after another. */
export function BatchStart({
  account,
  batch: { kind, size, added, waits },
  onShowNew,
}: {
  account: string;
  batch: BatchNow;
  onShowNew: () => void;
}) {
  return (
    <>
      {kind !== "first" && !waits && (
        <p className="next" data-batch={account} tabIndex={-1}>
          {kind === "again"
            ? "Back to the ones you left"
            : size === 1
              ? "Here is the next one"
              : `Here are the next ${size}`}
        </p>
      )}
      {added > 0 && !waits && (
        <button type="button" className="fresh" onClick={onShowNew}>
          <Icon name="up" />
          Show {added} new
        </button>
      )}
    </>
  );
}

/** Beside the list the button stays where it is, so a double click would be for a batch that nobody has seen. */
const once =
  (press: () => void) =>
  ({ detail }: MouseEvent) => {
    if (detail < 2) {
      press();
    }
  };

/** What to do with those of a batch that nobody has moved. */
export function BatchEnd({
  batch: { next, isShort, waits },
  here,
  older,
  isAlone,
  onArchive,
  onLeave,
  onOlder,
}: {
  batch: BatchNow;
  /** How many of its threads are still here. */
  here: number;
  older: Older;
  /** No other account shows. */
  isAlone: boolean;
  /** Nothing if core can't move a thread there. */
  onArchive: (() => void) | undefined;
  onLeave: () => void;
  onOlder: () => void;
}) {
  const id = useId();
  const isWanted = isShort && older === undefined;
  useEffect(() => {
    if (isWanted) {
      onOlder();
    }
  }, [isWanted, onOlder]);
  if (waits) {
    return <OlderButton what="threads" state={older ?? "loading"} onPress={onOlder} />;
  }
  if (here === 0 || (!onArchive && next === 0)) {
    return null;
  }
  const Title = isAlone ? "h2" : "h3";
  return (
    <section className="rest" aria-labelledby={id}>
      <div>
        <Title id={id}>Don’t need {these(here)}?</Title>
        {onArchive && (
          <button type="button" className="btn" onClick={once(onArchive)}>
            <Icon name="archive" />
            Archive {these(here)}
          </button>
        )}
        {next > 0 && (
          <button type="button" className="link" onClick={once(onLeave)}>
            Leave {here === 1 ? "it" : "them"} and show the next {next === 1 ? "one" : next}
          </button>
        )}
      </div>
    </section>
  );
}

/** Sweep with nothing in it. `waiting` is the part of Waiting to go to. */
export function SweepDone({ waiting, onGo }: { waiting: List; onGo: (path: string) => void }) {
  const [now] = ROW;
  return (
    <div className="card done">
      <h2 data-batch="" tabIndex={-1}>
        That’s all the new mail
      </h2>
      <Actions>
        {now && (
          <Link to={now.path} className="btn" onPress={() => onGo(now.path)}>
            Go to {now.name}
          </Link>
        )}
        <Link to={waiting.path} className="btn two" onPress={() => onGo(waiting.path)}>
          Look at {WAITING.name}
        </Link>
      </Actions>
    </div>
  );
}
