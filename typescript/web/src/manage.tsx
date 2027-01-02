import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Dialog } from "./dialog";
import { Icon } from "./icons";
import { Chip, NO_COUNTS, threadsOn } from "./label";
import { nameProblem, type OwnLabel, roomProblem, tidy } from "./labels";
import { Button } from "./parts";
import type { LoggedIn, Session } from "./session";

/** The one place to add, rename and delete the labels of an account. */
export function ManageLabels({
  account,
  accountName,
  labels,
  onLabels,
  session,
  notices,
  onClose,
}: {
  account: string;
  /** If there are several accounts. */
  accountName: string | undefined;
  labels: OwnLabel[];
  onLabels: LoggedIn["onLabels"];
  session: Pick<Session, "addLabel" | "renameLabel" | "deleteLabel" | "tell">;
  /** What the user did, with "Undo". The page's own are behind the dialog. */
  notices: ReactNode;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string>();
  /** The label that is open. */
  const [open, setOpen] = useState<string>();
  /** What a screen reader says. */
  const [said, setSaid] = useState("");
  /** Finds what gets the focus next. */
  const [next, setNext] = useState<{ what: string }>();
  useLayoutEffect(() => {
    if (next) {
      box.current?.closest("dialog")?.querySelector<HTMLElement>(next.what)?.focus();
    }
  }, [next]);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  /** Asks core for something, and says so. Core can refuse it after the user has closed this. */
  const ask = async (saying: string, asked: Promise<string | undefined>) => {
    setSaid(saying);
    const why = await asked;
    if (why !== undefined && isHere.current) {
      setSaid("");
    } else if (why !== undefined) {
      session.tell(why);
    }
    return why;
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const name = tidy(typed);
    const mistake = nameProblem(name, labels) ?? roomProblem(labels);
    setProblem(mistake);
    if (mistake !== undefined) {
      setNext({ what: "#new-label" });
      return;
    }
    setTyped("");
    const why = await ask(`Added the label “${name}”`, session.addLabel(account, name));
    if (why !== undefined) {
      setProblem(why);
      // Unless they are typing another by now.
      setTyped((now) => (now === "" ? name : now));
    }
  };
  const wrong = useId();
  return (
    <Dialog title="Manage labels" onClose={onClose}>
      <div ref={box} className="manage">
        {accountName !== undefined && (
          <p className="quiet">
            <bdi>{accountName}</bdi>
          </p>
        )}
        <form onSubmit={(event) => void add(event)}>
          <label htmlFor="new-label">Add a label</label>
          <div className="field">
            <input
              id="new-label"
              value={typed}
              autoComplete="off"
              aria-invalid={problem !== undefined}
              aria-describedby={wrong}
              onChange={({ target }) => {
                setTyped(target.value);
                setProblem(undefined);
              }}
            />
            <button type="submit" className="btn">
              Add
            </button>
          </div>
          <p id={wrong} className="wrong" role="alert">
            {problem}
          </p>
        </form>
        {labels.length === 0 && (
          <p className="quiet">
            A label says what mail is about, so you can find it again. You can put one on a thread.
          </p>
        )}
        {onLabels === "failed" && <p className="quiet">{NO_COUNTS}</p>}
        <ul>
          {labels.map((label) => (
            <Row
              key={label.id}
              label={label}
              labels={labels}
              number={typeof onLabels === "object" ? (onLabels[label.id] ?? 0) : undefined}
              isOpen={open === label.id}
              onToggle={() => setOpen(open === label.id ? undefined : label.id)}
              onFocus={(what) => setNext({ what })}
              onRename={(name) =>
                ask(
                  `Renamed “${label.name}” to “${name}”`,
                  session.renameLabel(account, label.id, name),
                )
              }
              onDelete={() => {
                setOpen(undefined);
                setSaid("");
                setNext({ what: "h2" });
                void session.deleteLabel(account, label);
              }}
            />
          ))}
        </ul>
        {/* It is always there, as a screen reader says only what changes in it. */}
        <output className="spoken">{said}</output>
        {notices}
      </div>
    </Dialog>
  );
}

/** One label, which opens to rename or delete it. */
function Row({
  label: { id, name, isNew = false },
  labels,
  number,
  isOpen,
  onToggle,
  onFocus,
  onRename,
  onDelete,
}: {
  label: OwnLabel;
  labels: OwnLabel[];
  /** How many threads it is on, if core has said so. */
  number: number | undefined;
  isOpen: boolean;
  onToggle: () => void;
  /** Says what gets the focus, once this has drawn it. */
  onFocus: (selector: string) => void;
  /** It gives why it couldn't, if so. */
  onRename: (name: string) => Promise<string | undefined>;
  onDelete: () => void;
}) {
  /** What the user has typed over its name. */
  const [typed, setTyped] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [isAsking, setAsking] = useState(false);
  const wrong = useId();
  const toggle = () => {
    setTyped(undefined);
    setProblem(undefined);
    setAsking(false);
    onToggle();
  };
  const rename = async (event: FormEvent) => {
    event.preventDefault();
    const wanted = tidy(typed ?? name);
    const mistake = nameProblem(wanted, labels, id);
    setProblem(mistake);
    if (mistake !== undefined) {
      onFocus("#rename-label");
      return;
    }
    setTyped(undefined);
    onFocus(`[aria-controls="${id}"]`);
    if (wanted !== name) {
      const why = await onRename(wanted);
      if (why !== undefined) {
        setTyped((now) => now ?? wanted);
        setProblem(why);
      }
    }
  };
  return (
    <li>
      <button
        type="button"
        className="open"
        aria-expanded={isOpen}
        aria-controls={id}
        // Core hasn't given it an ID yet.
        aria-disabled={isNew}
        onClick={isNew ? undefined : toggle}
      >
        <Chip name={name} />
        <span className="number">{saysNumber(number)}</span>
        <Icon name={isOpen ? "up" : "down"} />
      </button>
      <div id={id} hidden={!isOpen}>
        {isOpen && (
          <>
            <form onSubmit={(event) => void rename(event)}>
              <div className="field">
                <input
                  id="rename-label"
                  aria-label="Name"
                  value={typed ?? name}
                  autoComplete="off"
                  aria-invalid={problem !== undefined}
                  aria-describedby={wrong}
                  onChange={({ target }) => {
                    setTyped(target.value);
                    setProblem(undefined);
                  }}
                />
                <button type="submit" className="btn">
                  Rename
                </button>
              </div>
              <p id={wrong} className="wrong" role="alert">
                {problem}
              </p>
            </form>
            {isAsking ? (
              <div className="question">
                <p>
                  <strong>
                    Delete “<bdi>{name}</bdi>”?
                  </strong>{" "}
                  {saysLost(number)} No mail is deleted.
                </p>
                <div className="actions">
                  <Button onPress={onDelete}>Delete label</Button>
                  <button
                    type="button"
                    className="link keep"
                    onClick={() => {
                      setAsking(false);
                      onFocus(".delete");
                    }}
                  >
                    Keep it
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="link delete"
                onClick={() => {
                  setAsking(true);
                  onFocus(".keep");
                }}
              >
                Delete this label
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
}

function saysNumber(number: number | undefined): string {
  if (number === undefined) {
    return "";
  }
  return number === 0 ? "No thread has it" : threadsOn(number);
}

function saysLost(number: number | undefined): string {
  if (number === undefined) {
    return "The threads that have it will lose it.";
  }
  return number === 0 ? "No thread has it." : `${threadsOn(number)} will lose this label.`;
}
