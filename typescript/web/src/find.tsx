import { useId, useState } from "react";
import { LONGEST_SEARCH } from "./core";
import { type Choices, FilterRow } from "./filter";
import {
  countSet,
  type Filters,
  isSearchable,
  NO_FILTERS,
  type Wanted,
  withoutGone,
} from "./filters";
import { Icon } from "./icons";
import { Button, Failed } from "./parts";
import {
  backTo,
  type Found,
  saysFound,
  saysLimited,
  saysMissing,
  saysOnlyWords,
  type Trouble,
} from "./search";

const SAYS = "Search all mail";

/** The filters of the lists. They are in memory only, so a reload or a log out forgets them. */
export interface Filtering {
  /** Whether the row of filters shows. It stays so on every page that has the box. */
  isOpen: boolean;
  /** What was chosen on a list, for the next search. */
  held: Filters;
  onToggle: () => void;
  onHold: (filters: Filters) => void;
}

/**
 * The box at the top of Everything, with a button that shows the filters under it. It searches only when the user says so,
 * with Enter, the key of a phone's keyboard, the magnifying glass or a filter, as each search costs. The browser mustn't
 * keep what was typed, for the next person here.
 */
export function SearchBox({
  sought,
  choices,
  filtering: { isOpen, held, onToggle, onHold },
  onSearch,
  onClear,
}: {
  /** What was searched for, if its results show. */
  sought: Wanted | undefined;
  /** What the filters can be. */
  choices: Choices;
  filtering: Filtering;
  onSearch: (wanted: Wanted) => void;
  /** The box is empty now, and the user is done with the search. */
  onClear: () => void;
}) {
  const row = useId();
  const [text, setText] = useState(sought?.text ?? "");
  /** What was chosen on the results since, and that can't be searched for yet. */
  const [changed, setChanged] = useState<Filters>();
  const [isLacking, setLacking] = useState(false);
  const filters = withoutGone(sought ? (changed ?? sought.filters) : held, choices.accounts);
  const number = countSet(filters);
  const isTold = number > 0 && !isOpen;
  const forget = () => {
    setLacking(false);
    setChanged(undefined);
    onHold(NO_FILTERS);
  };
  const search = (wanted: Wanted) => {
    forget();
    onSearch(wanted);
  };
  const filter = (next: Filters) => {
    const wanted = { text, filters: next };
    if (isSearchable(wanted)) {
      search(wanted);
      return;
    }
    // They wait for words, or for a sender.
    setLacking(false);
    if (sought) {
      setChanged(next);
    } else {
      onHold(next);
    }
  };
  return (
    <search>
      <form
        className="find"
        onSubmit={(event) => {
          event.preventDefault();
          const wanted = { text, filters };
          if (isSearchable(wanted)) {
            search(wanted);
          } else {
            setLacking(number > 0);
            enterBox();
          }
        }}
      >
        {/* Its name isn't that of the button in the band, which only leads here. */}
        <button type="submit" aria-label="Search for this" title="Search for this">
          <Icon name="search" />
        </button>
        <input
          type="search"
          aria-label={SAYS}
          placeholder={SAYS}
          enterKeyHint="search"
          autoComplete="off"
          maxLength={LONGEST_SEARCH}
          value={text}
          onChange={({ target }) => {
            setLacking(false);
            setText(target.value);
          }}
          onKeyDown={(event) => {
            // The browser would empty the box. This only leaves it, so that the keyboard shortcuts work again.
            if (event.key === "Escape") {
              event.preventDefault();
              document.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
            }
          }}
        />
        {(text !== "" || sought || number > 0) && (
          <button
            type="button"
            aria-label="Clear the search"
            title="Clear the search"
            onClick={() => {
              setText("");
              forget();
              onClear();
            }}
          >
            <Icon name="close" />
          </button>
        )}
        <button
          type="button"
          className={isTold ? "opener set" : "opener"}
          aria-label={isTold ? `Filters, ${number} set` : "Filters"}
          aria-expanded={isOpen}
          aria-controls={isOpen ? row : undefined}
          title="Filters"
          onClick={onToggle}
        >
          <Icon name="filter" />
          <span>Filters</span>
          {isTold && <b>{number}</b>}
        </button>
      </form>
      {isLacking && (
        <p className="wrong" role="alert">
          Type some words, or choose who it’s from.
        </p>
      )}
      {isOpen && <FilterRow id={row} filters={filters} choices={choices} onChange={filter} />}
    </search>
  );
}

/** Puts the cursor in the box, if there is one on the page. What is in it is selected, so that typing replaces it. */
export function enterBox(): boolean {
  const box = document.querySelector<HTMLInputElement>(".find input");
  box?.focus();
  box?.select();
  return box !== null;
}

/** What a search found in an account, over the cards, of which `here` are still there. */
export function FoundStart({
  found,
  here,
  onAgain,
}: {
  found: Found;
  here: number;
  onAgain: () => void;
}) {
  const { given, trouble } = found;
  const only = saysOnlyWords(found);
  return (
    <>
      <Limit trouble={trouble} />
      {trouble?.why === "failed" &&
        (given ? (
          <p className="notice" role="alert">
            Couldn’t refresh. These are the results as they were.
          </p>
        ) : (
          <Failed what="Couldn’t search." onAgain={onAgain} />
        ))}
      {/* It is always there, as a screen reader says only what changes in it. */}
      <output className={given && here === 0 ? "found aside" : "found"}>
        {saysFound(found, here)}
      </output>
      {only !== undefined && <p className="found">{only}</p>}
    </>
  );
}

/** That the user has searched as often as they may for now. */
function Limit({ trouble }: { trouble: Trouble | undefined }) {
  return (
    trouble?.why === "limited" && (
      <p className="notice" role="alert">
        {saysLimited(trouble.until)}
      </p>
    )
  );
}

/** What may be missing in an account, under the cards, and the way to go further back. */
export function FoundEnd({ found, onBack }: { found: Found; onBack: () => void }) {
  const { back, asking } = found;
  const trouble = back && "trouble" in back ? back.trouble : undefined;
  const isGoing = back !== undefined && "asking" in back;
  const missing = saysMissing(found);
  return (
    missing.length > 0 && (
      <div className="missing">
        {missing.map((says) => (
          <p key={says}>{says}</p>
        ))}
        <Limit trouble={trouble} />
        {trouble?.why === "failed" ? (
          <Failed what="Couldn’t search further back." onAgain={onBack} />
        ) : (
          backTo(found) !== undefined && (
            <button
              type="button"
              className="link"
              aria-disabled={isGoing || asking !== undefined}
              onClick={onBack}
            >
              {isGoing ? "Searching further back…" : "Search further back"}
            </button>
          )
        )}
      </div>
    )
  );
}

/** For when nothing fits. */
export const ClearFilters = ({ onPress }: { onPress: () => void }) => (
  <div className="missing">
    <Button onPress={onPress} quiet>
      Clear the filters
    </Button>
  </div>
);
