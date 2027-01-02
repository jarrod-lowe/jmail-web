import type { StartingRules } from "./core";
import type { Browser } from "./login";
import type { RulesSeen } from "./rules";
import { missingFrom, offerFor } from "./starting";

/** The version of the starting rules that this browser showed last, or that had nothing to look at. */
const NOTED = "jmail.startingRules";

/** Whether a dot says that there are starting rules to look at. */
export interface StartingDot {
  shows: () => boolean;
  /** Whether somebody has yet to look into this version, which is the one that core has now. */
  isDue: (version: string | undefined) => boolean;
  /**
   * Looks into the starting rules, beside the rules of every account. `isSeen` says that the page shows them all. If
   * any couldn't be had, nothing changes.
   */
  look: (starting: StartingRules | undefined, accounts: RulesSeen[], isSeen: boolean) => void;
  clear: () => void;
}

export function openStartingDot(storage: Browser["localStorage"]): StartingDot {
  /** What was looked into last, and whether there was anything. */
  let last: { version: string; hasAny: boolean } | undefined;
  /** The same as the browser keeps, for one that can't. */
  let noted: string | undefined;

  function isNoted(version: string): boolean {
    try {
      return version === noted || version === storage.getItem(NOTED);
    } catch {
      return false;
    }
  }

  function note(version: string): void {
    noted = version;
    try {
      storage.setItem(NOTED, version);
    } catch {
      // Then the dot comes back when the app is opened again.
    }
  }

  return {
    shows: () => last !== undefined && last.hasAny && !isNoted(last.version),
    isDue: (version) => version !== undefined && version !== last?.version && !isNoted(version),
    look: (starting, accounts, isSeen) => {
      const all = accounts.flatMap((one) =>
        one.state === "shown" && !one.isOld && !one.isLoading ? [one.rules.lists] : [],
      );
      if (!starting || all.length < accounts.length) {
        return;
      }
      const hasAny = all.some(
        (lists) =>
          missingFrom(lists, starting).length > 0 ||
          lists.some(({ rules }) => rules.some((rule) => offerFor(rule, starting)?.isNew)),
      );
      last = { version: starting.version, hasAny };
      if (isSeen || !hasAny) {
        note(starting.version);
      }
    },
    clear: () => {
      last = undefined;
    },
  };
}
