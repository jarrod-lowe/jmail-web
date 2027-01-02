import { useState } from "react";
import { LONGEST_SEARCH } from "./core";
import { Icon } from "./icons";
import { Failed } from "./parts";
import { type Found, saysFound, saysLimited, saysOnlyWords } from "./search";

const SAYS = "Search all mail";

/**
 * The box at the top of Everything. It searches only when the user says so, with Enter or the key of a phone's keyboard, as
 * each search costs. The browser mustn't keep what was typed, for the next person here.
 */
export function SearchBox({
  text: given,
  isResults,
  onSearch,
  onClear,
}: {
  /** What was searched for, if its results show. */
  text: string;
  isResults: boolean;
  onSearch: (text: string) => void;
  /** The box is empty now. */
  onClear: () => void;
}) {
  const [text, setText] = useState(given);
  return (
    <search>
      <form
        className="find"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(text);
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
        {(text !== "" || isResults) && (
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
      {trouble?.why === "limited" && (
        <p className="notice" role="alert">
          {saysLimited(trouble.until)}
        </p>
      )}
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
