import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  addressName,
  contactOf,
  domainOf,
  type Draft,
  MOST_LABELS,
  nameIn,
  toBlock,
} from "./contacts";
import type { Contact, Person } from "./core";
import { Dialog } from "./dialog";
import type { OwnLabel } from "./labels";
import { shownName } from "./names";
import type { Session } from "./session";

/** How many contacts to name that the label isn't for. */
const FEW = 3;

/** Whom to block, of a sender and everyone at their domain. It says which contacts that changes. */
export function BlockSender({
  account,
  sender,
  label,
  contacts,
  canMove,
  session,
  onClose,
}: {
  account: string;
  sender: Person;
  /** The label of whoever is blocked. */
  label: OwnLabel;
  contacts: Contact[];
  /** Whether the open thread can go to Spam. */
  canMove: boolean;
  session: Pick<Session, "block" | "tell">;
  onClose: () => void;
}) {
  const [isEveryone, setEveryone] = useState(false);
  const [isMoved, setMoved] = useState(true);
  const [wrong, setWrong] = useState("");
  /** What is on its way to core. Meanwhile the contacts change, and the dialog stays as it is. */
  const [sending, setSending] = useState<Draft[]>();
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const domain = domainOf(sender.value);
  const targets = sending ?? toBlock(sender, isEveryone, contacts, label.id);
  const fits = contactOf(sender.value, contacts);
  const own = fits?.addresses.some(({ value }) => value === sender.value) ? fits : undefined;
  const isMany = own !== undefined && own.addresses.length > 1;
  const full = targets.find(({ id, labels }) => id !== undefined && labels.length >= MOST_LABELS);
  const canBlock = targets.length > 0 && full === undefined;

  const block = async () => {
    if (sending || !canBlock) {
      return;
    }
    setWrong("");
    setSending(targets);
    const now = await session.block(account, targets, label.id, canMove && isMoved);
    if ("why" in now) {
      const says = `Nobody was blocked${canMove && isMoved ? ", and nothing was moved" : ""}. ${now.why}`;
      if (isHere.current) {
        setSending(undefined);
        setWrong(says);
      } else {
        session.tell(says);
      }
      return;
    }
    if (isHere.current) {
      // Nobody hears what is said behind a dialog.
      flushSync(onClose);
    }
    await now.say();
  };

  return (
    <Dialog
      title={`Block ${shownName(own?.name === undefined ? sender : { ...sender, name: own.name })}`}
      onClose={onClose}
    >
      <div className="contact" inert={sending !== undefined}>
        <fieldset className="ticks" aria-label="Whom to block">
          <label>
            <input
              type="radio"
              name="whom"
              data-first
              checked={!isEveryone}
              onChange={() => setEveryone(false)}
            />
            <bdi>
              {isMany
                ? `${own.addresses.length === 2 ? "Both" : `All ${own.addresses.length}`} addresses of ${nameIn(own)}`
                : sender.value}
            </bdi>
          </label>
          {domain !== undefined && (
            <label>
              <input
                type="radio"
                name="whom"
                checked={isEveryone}
                onChange={() => setEveryone(true)}
              />
              <bdi>{addressName(domain)}</bdi>
            </label>
          )}
        </fieldset>
        {/* A screen reader says what changes in it. */}
        <div className="quiet gets" aria-live="polite">
          {targets.length === 0 && <p>They have the label “{label.name}” already.</p>}
          {/* The sender's own contact is the first, and beside that of the domain it is the exception. */}
          {targets.toReversed().map((target, nth) => (
            <Gets key={target.id ?? ""} target={target} label={label} isOwnToo={nth > 0} />
          ))}
          {isEveryone && domain !== undefined && (
            <Others those={othersAt(domain, contacts, targets, label.id)} />
          )}
          {full && (
            <p>
              {nameIn(full)} has {MOST_LABELS} labels, and there is no room for another. Take one
              off first.
            </p>
          )}
        </div>
        {canMove && (
          <div className="ticks">
            <label>
              <input
                type="checkbox"
                checked={isMoved}
                onChange={({ target }) => setMoved(target.checked)}
              />
              <span>Move this conversation to Spam too</span>
            </label>
          </div>
        )}
      </div>
      <p className="wrong" role="alert">
        {wrong}
      </p>
      <div className="end">
        <button
          type="button"
          className="btn"
          aria-disabled={sending !== undefined || !canBlock}
          onClick={() => void block()}
        >
          {sending ? "Blocking…" : "Block"}
        </button>
      </div>
    </Dialog>
  );
}

/** What a contact gets, and all that it is for. */
function Gets({ target, label, isOwnToo }: { target: Draft; label: OwnLabel; isOwnToo: boolean }) {
  const { id, addresses } = target;
  const isMany = addresses.length > 1;
  if (id === undefined) {
    return <p>Puts them in your contacts, with the label “{label.name}”.</p>;
  }
  return (
    <>
      <p>
        {isOwnToo
          ? `${nameIn(target)} has a contact of their own, which gets it too.`
          : `${nameIn(target)} is in your contacts, and gets the label “${label.name}”.`}
        {isMany && " That is for:"}
      </p>
      {isMany && (
        <ul>
          {addresses.map(({ value }) => (
            <li key={value}>
              <bdi>{addressName(value)}</bdi>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Who at a domain has a closer contact without the label, so that the one of the domain isn't for them. */
function othersAt(domain: string, all: Contact[], targets: Draft[], label: string): Contact[] {
  const isAt = ({ value }: { value: string }) =>
    value !== domain && (value.endsWith(domain) || value.endsWith(`.${domain.slice(1)}`));
  return all.filter(
    ({ id, labels, addresses }) =>
      !labels.includes(label) && !targets.some((one) => one.id === id) && addresses.some(isAt),
  );
}

function Others({ those }: { those: Contact[] }) {
  if (those.length === 0) {
    return null;
  }
  const names = those.slice(0, FEW).map(nameIn);
  const more = those.length - names.length;
  const all = more > 0 ? [...names, `${more} more`] : names;
  const last = all.pop();
  return (
    <p>
      This isn’t for {[all.join(", "), last].filter(Boolean).join(" and ")}, who{" "}
      {those.length > 1 ? "have" : "has"} a contact of their own without the label.
    </p>
  );
}
