import { Icon } from "./icons";
import type { OwnLabel } from "./labels";
import { isLabelList, labelPath, type List } from "./lists";
import { Button, Link } from "./parts";
import type { Listed, LoggedIn } from "./session";

/** How many labels a card has room for. */
const MOST_ON_CARD = 2;

/** The name of a label. A person wrote it, so it is kept to its own direction. */
export function Chip({ name }: { name: string }) {
  return (
    <span className="label">
      <bdi>{name}</bdi>
    </span>
  );
}

/** The first labels of a card, and how many more there are. */
export function CardLabels({ labels }: { labels: OwnLabel[] }) {
  const more = labels.length - MOST_ON_CARD;
  return (
    labels.length > 0 && (
      <>
        <span className="unseen">{labels.length === 1 ? "Label: " : "Labels: "}</span>
        {labels.slice(0, MOST_ON_CARD).map(({ id, name }) => (
          <Chip key={id} name={name} />
        ))}
        {more > 0 && (
          <span>
            <span aria-hidden="true">+{more}</span>
            <span className="unseen"> and {more} more</span>
          </span>
        )}
      </>
    )
  );
}

/** A number of threads, as the list of labels says it. */
export const threadsOn = (number: number) => `${number} ${number === 1 ? "thread" : "threads"}`;

export const NO_COUNTS = "Couldn’t get how many threads each label is on.";

/** The button that opens the list of labels, and the list. */
export function LabelsMenu({
  list,
  accounts,
  onLabels,
  isOpen,
  isBeside,
  onToggle,
  onGo,
  onManage,
}: {
  list: List;
  accounts: Listed[];
  onLabels: LoggedIn["onLabels"];
  isOpen: boolean;
  /** The parts of Everything are beside the list. */
  isBeside: boolean;
  onToggle: () => void;
  onGo: (path: string) => void;
  onManage: (account: string) => void;
}) {
  const chosen = accounts.flatMap(({ labels }) => labels).find(({ id }) => id === list.id);
  // The open list beside the threads says it itself.
  const isNamed = isLabelList(list) && !(isBeside && isOpen);
  const counts = typeof onLabels === "object" ? onLabels : {};
  return (
    <>
      <button
        type="button"
        className="labels"
        aria-expanded={isOpen}
        aria-current={isNamed ? "true" : undefined}
        onClick={onToggle}
      >
        <Icon name="tag" />
        <span className="name">
          {isNamed && chosen ? (
            <>
              <span className="unseen">Label: </span>
              <bdi>{chosen.name}</bdi>
            </>
          ) : (
            "Labels"
          )}
        </span>
        <Icon name={isOpen ? "up" : "down"} />
      </button>
      {isOpen && (
        <div className="panel">
          {accounts.map(({ id, name, labels }) => (
            <section key={id} aria-label={accounts.length > 1 ? `Labels of ${name}` : "Labels"}>
              {accounts.length > 1 && (
                <h2>
                  <bdi>{name}</bdi>
                </h2>
              )}
              {labels.length === 0 && <p className="quiet">You have no labels yet.</p>}
              {labels.length > 0 && (
                <ul>
                  {labels
                    // One that core hasn't made yet has no list.
                    .filter(({ isNew }) => !isNew)
                    .map((label) => (
                      <li key={label.id}>
                        <Link
                          to={labelPath(label.id)}
                          current={label.id === list.id ? "page" : undefined}
                          onPress={() => onGo(labelPath(label.id))}
                        >
                          <Chip name={label.name} />
                          <Threads number={counts[label.id]} />
                        </Link>
                      </li>
                    ))}
                </ul>
              )}
              <Button onPress={() => onManage(id)} quiet>
                Manage labels
              </Button>
            </section>
          ))}
          {onLabels === "failed" && <p className="quiet">{NO_COUNTS}</p>}
        </div>
      )}
    </>
  );
}

/** Nothing shows for none, as in the tabs. */
function Threads({ number = 0 }: { number: number | undefined }) {
  const [digits, ...words] = threadsOn(number).split(" ");
  return (
    number > 0 && (
      <>
        {" "}
        <b>
          {digits}
          <span className="unseen"> {words.join(" ")}</span>
        </b>
      </>
    )
  );
}
