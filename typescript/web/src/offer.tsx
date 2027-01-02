import { useState } from "react";
import type { LabelName, Rule } from "./core";
import { Button, Failed } from "./parts";
import type { RuleNames } from "./rules";
import { differing, type Offer } from "./starting";
import { lineOf, type Part } from "./words";

/** What it takes to show the steps of a rule. */
export interface Known {
  labels: LabelName[];
  names: RuleNames;
  onAgain: () => void;
}

/** What the user can do about the steps of a starting rule. */
export interface Choice extends Offer {
  onTake: () => void;
  onKeep: () => void;
}

/** The steps of a rule, and those of its starting rule if they are others. */
export function StepsOf({
  rule,
  offer,
  ...known
}: Known & { rule: Rule; offer: Choice | undefined }) {
  const [isSeen, setSeen] = useState(false);
  if (!offer) {
    return <Steps rule={rule} {...known} />;
  }
  const { now, isNew, isEdited, onTake, onKeep } = offer;
  const isShown = isNew || isSeen;
  const [mine, others] = differing(rule.steps, now.steps);
  return (
    <>
      {isNew && isEdited && <p className="quiet">You changed these steps.</p>}
      {isShown && <h5>Your steps</h5>}
      <Steps rule={rule} {...known} {...(isShown && { differs: mine })} />
      {!isNew && (
        <p className="quiet">
          Its steps aren’t those of the starting rule.{" "}
          <button
            type="button"
            className="link"
            aria-label={`${isSeen ? "Hide" : "See"} the starting steps: ${rule.name}`}
            onClick={() => setSeen(!isSeen)}
          >
            {isSeen ? "Hide" : "See"} the starting steps
          </button>
        </p>
      )}
      {isShown && (
        <div className="offer">
          <h5>{isNew ? "The starting rule has changed" : "The starting steps"}</h5>
          {now.description !== undefined && now.description !== rule.description && (
            <p className="quiet">
              <bdi>{now.description}</bdi>
            </p>
          )}
          <Steps rule={now} {...known} differs={others} />
          <div className="actions">
            <Button onPress={onTake} name={`Use these steps: ${rule.name}`}>
              Use these steps
            </Button>
            {isNew && (
              <Button onPress={onKeep} quiet name={`Keep mine: ${rule.name}`}>
                Keep mine
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** What a rule does, one step in each line. */
function Steps({
  rule: { when, steps },
  differs,
  labels,
  names,
  onAgain,
}: Known & {
  rule: Pick<Rule, "when" | "steps">;
  /** The steps that another version hasn't, by their numbers from 0. */
  differs?: ReadonlySet<number>;
}) {
  if (names === "loading") {
    return <output>Loading…</output>;
  }
  if (names === "failed") {
    return <Failed what="Couldn’t get what its steps say." onAgain={onAgain} />;
  }
  return (
    <ol>
      {steps.map((step, nth) => {
        const { kind, parts } = lineOf(step, { names, when, labels });
        return (
          // Steps have nothing else to tell them apart, and change only together.
          <li key={nth} className={differs?.has(nth) ? "differs" : undefined}>
            <span className="nth">
              {nth + 1}
              {differs?.has(nth) && <span className="unseen"> Differs </span>}
            </span>
            <span className="kind">{kind}</span>
            <StepSays parts={parts} />
          </li>
        );
      })}
    </ol>
  );
}

/** What one step says. */
export const StepSays = ({ parts }: { parts: Part[] }) => (
  <span>
    {parts.map(({ as, text }, place) => (
      <span key={place} className={as}>
        {as === "word" ? text : <bdi>{text}</bdi>}
      </span>
    ))}
  </span>
);
