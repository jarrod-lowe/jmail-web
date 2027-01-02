import { useState } from "react";
import { LONGEST_SEARCH } from "./core";
import { type Choices, FilterRow } from "./filter";
import { type Filters, isSearchable, NO_FILTERS, type Wanted, withoutGone } from "./filters";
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

/**
 * The box at the top of Everything, and the filters under it once something was searched for. It searches only when the
 * user says so, with Enter, the key of a phone's keyboard or a filter, as each search costs. The browser mustn't keep what
 * was typed, for the next person here.
 */
export function SearchBox({
  sought,
  choices,
  onSearch,
  onClear,
}: {
  /** What was searched for, if its results show. */
  sought: Wanted | undefined;
  /** What the filters can be. */
  choices: Choices;
  onSearch: (wanted: Wanted) => void;
  /** The box is empty now, and the user is done with the search. */
  onClear: () => void;
}) {
  const [text, setText] = useState(sought?.text ?? "");
  const filters = withoutGone(sought?.filters ?? NO_FILTERS, choices.accounts);
  const filter = (next: Filters) => {
    const wanted = { text, filters: next };
    // With no words, and the last sender gone, there is nothing left to search for.
    if (isSearchable(wanted)) {
      onSearch(wanted);
    } else {
      onClear();
    }
  };
  return (
    <search>
      <form
        className="find"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch({ text, filters });
        }}
      >
        <Icon name="search" />
        <input
          type="search"
          aria-label={SAYS}
          placeholder={SAYS}
          enterKeyHint="search"
          autoComplete="off"
          maxLength={LONGEST_SEARCH}
          value={text}
          onChange={({ target }) => setText(target.value)}
        />
        {(text !== "" || sought) && (
          <button
            type="button"
            aria-label="Clear the search"
            title="Clear the search"
            onClick={() => {
              setText("");
              onClear();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </form>
      {sought && <FilterRow filters={filters} choices={choices} onChange={filter} />}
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
