import {
  type FormEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  addressName,
  addressProblem,
  blockedLabel,
  type Draft,
  type Mistakes,
  mistakesIn,
  MOST_LABELS,
  NOBODY,
  titleOf,
} from "./contacts";
import type { Contact, NewContact } from "./core";
import { Dialog } from "./dialog";
import { Icon } from "./icons";
import { CardLabels } from "./label";
import { type OwnLabel, tidy } from "./labels";
import { Button, Failed, Link, Listing, Mark } from "./parts";
import { saysHidden } from "./pick";
import type { Listed, Session } from "./session";
import type { Side } from "./smooth";

type Saving = Pick<Session, "saveContact" | "deleteContact" | "tell">;

/** The contacts of each account, in core's order. Those that are blocked are apart. */
export function ContactsPage({
  side,
  back,
  accounts,
  session,
  onAgain,
}: {
  side?: Side | undefined;
  /** Where to go back to, and what that is called. */
  back: { path: string; name: string; onPress: () => void };
  accounts: Listed[];
  session: Saving;
  onAgain: () => void;
}) {
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The contact that is open, or a new one. */
  const [open, setOpen] = useState<{ account: string; was: Draft }>();
  /** The one that was saved last, which gets the focus. */
  const [saved, setSaved] = useState<{ id: string }>();
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);
  useLayoutEffect(() => {
    if (saved) {
      const rows = main.current?.querySelectorAll<HTMLElement>("[data-contact]") ?? [];
      [...rows].find((row) => row.dataset["contact"] === saved.id)?.focus();
    }
  }, [saved]);

  const several = accounts.length > 1;
  const contactsOf = ({ id: account, name: called, contacts: seen, labels }: Listed) => {
    if (seen.state === "failed") {
      const what = `Couldn’t get the contacts${several ? ` of ${called}` : ""}.`;
      return <Failed what={what} onAgain={onAgain} />;
    }
    if (seen.state === "loading") {
      return <output>Loading…</output>;
    }
    const { contacts, isOld } = seen;
    const blocked = blockedLabel(labels);
    const isBlocked = (one: Contact) => blocked !== undefined && one.labels.includes(blocked.id);
    const list = (those: Contact[]) =>
      those.length > 0 && (
        <ul className="people">
          {those.map((one) => (
            <Row
              key={one.id}
              contact={one}
              labels={labels}
              onOpen={() => setOpen({ account, was: one })}
            />
          ))}
        </ul>
      );
    const apart = contacts.filter(isBlocked);
    return (
      <>
        {isOld && (
          <p className="notice" role="alert">
            Couldn’t refresh. These are the contacts as they were.
          </p>
        )}
        <div className="adds">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpen({ account, was: NOBODY })}
          >
            <Icon name="plus" />
            Add a contact
          </button>
        </div>
        {contacts.length === 0 && <p className="quiet">You have no contacts yet.</p>}
        {list(contacts.filter((one) => !isBlocked(one)))}
        {blocked && apart.length > 0 && (
          <section>
            <h3>
              <bdi>{blocked.name}</bdi>
            </h3>
            {list(apart)}
          </section>
        )}
      </>
    );
  };

  return (
    <>
      <main
        className={["page", "contacts", side && `from-${side}`].filter(Boolean).join(" ")}
        ref={main}
      >
        <p>
          <Link to={back.path} className="back" onPress={back.onPress}>
            <Icon name="back" />
            <bdi>{back.name}</bdi>
          </Link>
        </p>
        <h1 ref={heading} tabIndex={-1}>
          Contacts
        </h1>
        {accounts.map((account) =>
          several ? (
            <section key={account.id} className="of" aria-label={account.name}>
              <h2>
                <bdi>{account.name}</bdi>
              </h2>
              {contactsOf(account)}
            </section>
          ) : (
            <div key={account.id} className="of">
              {contactsOf(account)}
            </div>
          ),
        )}
      </main>
      {open && (
        <EditContact
          {...open}
          labels={accounts.find(({ id }) => id === open.account)?.labels ?? []}
          session={session}
          onSaved={(id) => setSaved({ id })}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

function Row({
  contact,
  labels,
  onOpen,
}: {
  contact: Contact;
  labels: OwnLabel[];
  onOpen: () => void;
}) {
  const title = titleOf(contact);
  const addresses = contact.addresses.map(({ value }) => addressName(value));
  const others = addresses[0] === title ? addresses.slice(1) : addresses;
  const own = labels.filter(({ id }) => contact.labels.includes(id));
  return (
    <li>
      <button
        type="button"
        className="open"
        data-contact={contact.id}
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        <Mark name={title} />
        <span className="about">
          <bdi>{title}</bdi>
          {others.length > 0 && (
            <small>
              <Listing texts={others} />
            </small>
          )}
        </span>
        {own.length > 0 && (
          <span className="chips">
            <CardLabels labels={own} />
          </span>
        )}
      </button>
    </li>
  );
}

/** Changes a contact, or adds the one in `was`, which can have something in it already. Nothing changes until "Save". */
export function EditContact({
  account,
  was,
  labels,
  title = "Add a contact",
  session,
  onSaved,
  onClose,
}: {
  account: string;
  was: Draft;
  labels: OwnLabel[];
  /** What a new one is called, if not "Add a contact". */
  title?: string;
  session: Saving;
  /** It is called once the dialog is gone. */
  onSaved?: (id: string) => void;
  onClose: () => void;
}) {
  const { id } = was;
  const box = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(was.name ?? "");
  const [addresses, setAddresses] = useState(was.addresses);
  const [typed, setTyped] = useState("");
  const [on, setOn] = useState<ReadonlySet<string>>(new Set(was.labels));
  const [wrong, setWrong] = useState<Mistakes>({});
  const [isSaving, setSaving] = useState(false);
  /** What a screen reader says. */
  const [said, setSaid] = useState("");
  /** Finds what gets the focus next. */
  const [next, setNext] = useState<{ what: string }>();
  useLayoutEffect(() => {
    if (next) {
      box.current?.querySelector<HTMLElement>(next.what)?.focus();
    }
  }, [next]);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const ids = { name: useId(), address: useId(), hint: useId() };
  const fix = (field: keyof Mistakes) =>
    setWrong(({ [field]: _fixed, all: _all, ...rest }) => rest);
  /** Says what is wrong, and goes to the first field that has something. */
  const refuse = (mistakes: Mistakes) => {
    setWrong(mistakes);
    const field = mistakes.name ? "name" : mistakes.addresses ? "address" : undefined;
    if (field) {
      setNext({ what: `[name="${field}"]` });
    }
  };

  /** All addresses, with the one that is only typed so far. */
  const withTyped = () => {
    const value = typed.trim();
    const isThere = addresses.some((one) => one.value === value.toLowerCase());
    return value === "" || isThere ? addresses : [...addresses, { kind: "email", value } as const];
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    const value = typed.trim();
    const all = withTyped();
    const why = value === "" ? undefined : addressProblem(value);
    if (why !== undefined) {
      refuse({ addresses: why });
      return;
    }
    setAddresses(all);
    setTyped("");
    setSaid(all === addresses ? "" : `Added: ${addressName(value)}`);
    setNext({ what: '[name="address"]' });
  };
  const remove = (place: number) => {
    const rest = addresses.toSpliced(place, 1);
    fix("addresses");
    setSaid(`Removed: ${addressName(addresses[place]?.value ?? "")}`);
    setAddresses(rest);
    // The next one takes its place.
    const heir = Math.min(place, rest.length - 1);
    setNext({ what: heir < 0 ? '[name="address"]' : `[data-nth="${heir}"]` });
  };

  const known = labels.filter(({ isNew }) => !isNew);
  const isKnown = (one: string) => known.some((label) => label.id === one);
  /** One that was deleted stays if the contact had it, as it comes back if it is restored. */
  const ticked = [...on].filter((one) => isKnown(one) || was.labels.includes(one));
  const tick = (one: string) => {
    const now = new Set(ticked);
    fix("labels");
    if (!now.delete(one)) {
      if (now.size >= MOST_LABELS) {
        const hidden = ticked.filter((each) => !isKnown(each)).length;
        const full = `A contact can have up to ${MOST_LABELS} labels. Take one off first.`;
        setWrong({ ...wrong, labels: `${full}${saysHidden(hidden)}` });
        return;
      }
      now.add(one);
    }
    setOn(now);
  };

  const save = async () => {
    if (isSaving) {
      return;
    }
    const called = tidy(name);
    const now: NewContact = {
      ...(called !== "" && { name: called }),
      addresses: withTyped(),
      labels: ticked,
    };
    const mistakes = mistakesIn(now);
    setSaid("");
    if (Object.keys(mistakes).length > 0) {
      refuse(mistakes);
      return;
    }
    setWrong({});
    setSaving(true);
    const answer = await session.saveContact(account, was, now);
    if ("mistakes" in answer) {
      if (isHere.current) {
        // What is being saved can't have the focus.
        flushSync(() => setSaving(false));
        refuse(answer.mistakes);
      } else {
        const why = Object.values(answer.mistakes).join(" ");
        session.tell(`“${titleOf(id === undefined ? now : was)}” wasn’t saved. ${why}`);
      }
      return;
    }
    if (isHere.current) {
      flushSync(onClose);
      if (answer.id !== undefined) {
        onSaved?.(answer.id);
      }
    }
    answer.say();
  };

  return (
    <Dialog title={id === undefined ? title : titleOf(was)} onClose={onClose}>
      {/* What is on its way to core can't change any more. */}
      <div ref={box} className="contact list" inert={isSaving}>
        <div className="written">
          <label htmlFor={ids.name}>Name</label>
          <input
            id={ids.name}
            name="name"
            value={name}
            autoComplete="off"
            data-first={id === undefined ? true : undefined}
            aria-invalid={wrong.name !== undefined}
            aria-describedby={`${ids.name}-wrong`}
            onChange={({ target }) => {
              setName(target.value);
              fix("name");
            }}
          />
          <Wrong id={`${ids.name}-wrong`}>{wrong.name}</Wrong>
        </div>
        <fieldset className="written">
          <legend>Addresses</legend>
          {addresses.length > 0 && (
            <ul>
              {addresses.map(({ value }, nth) => (
                <li key={value}>
                  <bdi>{addressName(value)}</bdi>
                  <button
                    type="button"
                    data-nth={nth}
                    aria-label={`Remove: ${addressName(value)}`}
                    title="Remove"
                    onClick={() => remove(nth)}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form className="field" onSubmit={add}>
            <input
              name="address"
              aria-label="Add an address"
              placeholder="Address, or @shop.example"
              value={typed}
              // Not "email", as the browser would refuse a whole domain.
              inputMode="email"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={wrong.addresses !== undefined}
              aria-describedby={`${ids.address}-wrong`}
              onChange={({ target }) => {
                setTyped(target.value);
                fix("addresses");
              }}
            />
            <button type="submit" className="btn two">
              Add
            </button>
          </form>
          <Wrong id={`${ids.address}-wrong`}>{wrong.addresses}</Wrong>
        </fieldset>
        <fieldset className="written" aria-describedby={ids.hint}>
          <legend>Labels</legend>
          <p id={ids.hint} className="quiet">
            {known.length > 0
              ? "For your rules to go by. They aren’t put on mail."
              : "You have no labels yet."}
          </p>
          <div className="ticks">
            {known.map((label) => (
              <label key={label.id}>
                <input type="checkbox" checked={on.has(label.id)} onChange={() => tick(label.id)} />
                <bdi>{label.name}</bdi>
              </label>
            ))}
          </div>
          <Wrong>{wrong.labels}</Wrong>
        </fieldset>
      </div>
      <Wrong>{wrong.all}</Wrong>
      {/* It is always there, as a screen reader says only what changes in it. */}
      <output className="spoken">{said}</output>
      <div className="end">
        {id !== undefined && !isSaving && (
          <Button
            quiet
            onPress={() => {
              onClose();
              void session.deleteContact(account, { ...was, id });
            }}
          >
            Delete
          </Button>
        )}
        <button type="button" className="btn" aria-disabled={isSaving} onClick={() => void save()}>
          {isSaving ? "Saving…" : "Save"}
        </button>
      </div>
    </Dialog>
  );
}

/** What is wrong with a field. It is always there, as a screen reader says only what changes in it. */
function Wrong({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="wrong" role="alert">
      {children}
    </p>
  );
}
