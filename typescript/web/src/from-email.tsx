import { useEffectEvent, useLayoutEffect, useState } from "react";
import { newRulePath } from "./address";
import type { Message } from "./core";
import { type Draft, isChanged } from "./draft";
import { Dialog } from "./dialog";
import { beginFrom, type Fact, factsOf } from "./facts";
import { Button, Failed } from "./parts";
import type { RuleNames } from "./rules";
import type { Listed, Session } from "./session";

/** How many addresses that an email is to show at first. It can be to a hundred. */
const FEW = 5;
/** The step that looks at the message, and the one that does something. */
const OTHER_STEPS = 2;

/** What a message has, to tick what a new rule is to check. Then the page of the rules opens, at that rule. */
export function RuleFromEmail({
  account: { id: account, labels, rules },
  message,
  thread,
  names,
  drafts,
  session,
  onClose,
}: {
  account: Listed;
  message: Message;
  /** The thread that the message is in, by its ID. */
  thread: string;
  names: RuleNames;
  drafts: ReadonlyMap<string, Draft>;
  session: Pick<Session, "getRulesOf" | "newRule" | "go">;
  onClose: () => void;
}) {
  /** What the user ticked, by what it checks. It stays if something can't be got. */
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [isAll, setAll] = useState(false);
  const path = newRulePath(account);
  const had = drafts.get(path);
  const get = useEffectEvent(() => void session.getRulesOf(account));
  useLayoutEffect(() => get(), []);

  if (had && isChanged(had)) {
    return (
      <Dialog title="Make a rule" onClose={onClose}>
        <p>You have a new rule that isn’t saved yet. Save it or cancel it first.</p>
        <div className="end">
          <Button onPress={() => session.go(path)}>Go to it</Button>
        </div>
      </Dialog>
    );
  }
  if (typeof names !== "object" || rules.state !== "shown") {
    const hasFailed = names === "failed" || rules.state === "failed";
    return (
      <Dialog title="Make a rule" onClose={onClose}>
        {hasFailed ? (
          <Failed
            what="Couldn’t get what a rule can check."
            onAgain={() => void session.getRulesOf(account)}
          />
        ) : (
          <output>Loading…</output>
        )}
      </Dialog>
    );
  }
  const known = { names, labels };
  const facts = factsOf(message, known);
  const addresses = facts.filter(({ key }) => key === "to");
  const hidden = new Set(isAll ? [] : addresses.slice(FEW));
  const isFull = ticked.size >= names.limits.steps - OTHER_STEPS;
  const tick = (id: string) => {
    const now = new Set(ticked);
    if (!now.delete(id)) {
      now.add(id);
    }
    setTicked(now);
  };
  const begin = () => {
    const chosen = facts.filter((one) => ticked.has(idOf(one)));
    const { when, place, has } = beginFrom(message, thread, chosen, rules.rules.lists, known);
    if (session.newRule(account, when, place, has)) {
      session.go(path);
    }
  };
  return (
    <Dialog title="What should the rule check?" onClose={onClose}>
      <p className="quiet">
        This is what the email has. The rule acts on mail where all that you tick is so.
      </p>
      <fieldset className="ticks" aria-label="What the email has">
        {facts
          .filter((one) => !hidden.has(one))
          .map((one) => {
            const id = idOf(one);
            return (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={ticked.has(id)}
                  disabled={isFull && !ticked.has(id)}
                  onChange={() => tick(id)}
                />
                <span>
                  {one.name} {one.how}{" "}
                  <strong>
                    <bdi>{one.value}</bdi>
                  </strong>
                </span>
              </label>
            );
          })}
        {hidden.size > 0 && (
          <button type="button" onClick={() => setAll(true)}>
            Show {hidden.size} more {hidden.size === 1 ? "address" : "addresses"}
          </button>
        )}
      </fieldset>
      <div className="end">
        <Button onPress={begin}>Next</Button>
      </div>
    </Dialog>
  );
}

const idOf = ({ step }: Fact) => JSON.stringify(step.if);
