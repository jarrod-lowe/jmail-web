import type { What } from "./changes";
import {
  Busy,
  type LabelName,
  NameTaken,
  NotThere,
  type Thread,
  TooMany,
  Unsure,
  Wrong,
} from "./core";
import { FLAGGED, isOwnLabel, type List, TABS } from "./lists";
import { visible } from "./names";

/** How many labels core lets a thread have. The flag isn't one of them, but deleted ones that were on it are. */
export const MOST_ON_THREAD = 9;
/** How many labels core lets an account have. */
const MOST = 200;
/** How many characters a name can have. */
const LONGEST = 60;

export const TOO_MANY = `You can have up to ${MOST} labels, and for now deleted ones count too.`;
export const TOO_MANY_ON_THREAD = `A thread can have up to ${MOST_ON_THREAD} labels.`;

/** A label as the user sees it. */
export interface OwnLabel extends LabelName {
  /** Core hasn't made it yet, so it has no ID that core knows. */
  isNew?: boolean;
}

/** A change to a label that the user asked for, until core has answered it. */
export interface LabelChange extends Pick<OwnLabel, "id" | "isNew"> {
  account: string;
  /** What it is to be called, or nothing if it is to be deleted. */
  name: string | undefined;
}

/** The user's changes to labels, and what core answered to them. It is to labels what `Changes` is to threads. */
export interface Labels {
  begin: (change: LabelChange) => void;
  /** Core answered, with the label as it is now, or with no name if it is deleted. Without an answer nothing changed. */
  end: (change: LabelChange, now?: Pick<LabelChange, "id" | "name">) => void;
  /** Core says that there is no such label. */
  gone: (account: string, id: string) => void;
  /** The labels of an account, in the order of their names, from those that core gave when it was asked at `asked`. */
  of: (account: string, given: LabelName[], asked: number) => OwnLabel[];
  clear: () => void;
}

/** `tick` puts what is asked for and what is answered in order. */
export function openLabels(tick: () => number): Labels {
  let waiting: LabelChange[] = [];
  let answers: (LabelChange & { when: number })[] = [];
  return {
    begin: (change) => {
      waiting = [...waiting, change];
    },
    end: (change, now) => {
      waiting = waiting.filter((one) => one !== change);
      if (now) {
        answers = [...answers, { ...now, account: change.account, when: tick() }];
      }
    },
    gone: (account, id) => {
      answers = [...answers, { account, id, name: undefined, when: tick() }];
    },
    of: (account, given, asked) => {
      const now = new Map<string, OwnLabel>(given.map((one) => [one.id, one]));
      for (const change of [...answers.filter(({ when }) => when > asked), ...waiting]) {
        const { id, name, isNew = false } = change;
        if (change.account === account && name === undefined) {
          now.delete(id);
        } else if (change.account === account && name !== undefined) {
          now.set(id, { id, name, ...(isNew && { isNew }) });
        }
      }
      return [...now.values()].toSorted(byName);
    },
    clear: () => {
      waiting = [];
      answers = [];
    },
  };
}

/** Puts labels in the order of their names. */
export const byName = (one: Pick<LabelName, "name">, other: Pick<LabelName, "name">) =>
  one.name.localeCompare(other.name, undefined, { sensitivity: "base", numeric: true });

/** The user's labels that are on a thread. It can have others too, such as a deleted one. */
export function labelsOn({ labels }: Pick<Thread, "labels">, all: OwnLabel[]): OwnLabel[] {
  const ids = new Set(labels.map(({ id }) => id));
  return all.filter(({ id }) => ids.has(id));
}

/** How many labels a thread has, by core's count. */
export const countOn = ({ labels }: Pick<Thread, "labels">) =>
  labels.filter(({ id }) => isOwnLabel(id)).length;

export const isFlagged = ({ labels }: Pick<Thread, "labels">) =>
  labels.some(({ id }) => id === FLAGGED.id);

/** A name as core keeps it. */
export const tidy = (name: string) => name.normalize("NFC").replace(/\s+/gu, " ").trim();

/** Nearly as core compares names: `STRASSE` is `Straße`. */
export const fold = (name: string) => tidy(name).toUpperCase().toLowerCase();
export const sameName = (one: string, other: string) => fold(one) === fold(other);

const PLACES = TABS.flatMap(({ name, lists }) => [name, ...lists.map((list) => list.name)]);
/** What the app calls other things beside the labels. */
const USED = ["All", "Unseen", FLAGGED.name, "Labels"];

/** Why a tidied name can't be a label's, or nothing if it can. `but` is the label that is to have it. Core decides. */
export function nameProblem(name: string, labels: OwnLabel[], but?: string): string | undefined {
  if (!visible(name)) {
    return "A label needs a name.";
  }
  // As core counts, and not as the browser does: an emoji is one.
  if (Array.from(name).length > LONGEST) {
    return `A label’s name can have up to ${LONGEST} characters.`;
  }
  const taken = labels.find((one) => one.id !== but && sameName(one.name, name));
  if (taken) {
    return alreadyHave(taken.name);
  }
  const used = USED.find((one) => sameName(one, name));
  if (used !== undefined) {
    return `jmail uses “${used}” already, so a label can’t have that name.`;
  }
  const place = PLACES.find((one) => sameName(one, name));
  return place === undefined
    ? undefined
    : `“${place}” is a place, so a label can’t have that name.`;
}

export const alreadyHave = (name: string) => `You already have a label called “${name}”.`;

/** Why there can't be `more` labels, or nothing if there can. */
export const roomProblem = (labels: OwnLabel[], more = 1) =>
  labels.length + more > MOST ? TOO_MANY : undefined;

/** Puts names together: "House, Money and Travel". */
export const both = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");

/** What a list is called. The name of a label can change, so it is looked up. */
export const listName = (list: List, labels: OwnLabel[]): string =>
  labels.find(({ id }) => id === list.id)?.name ?? list.name;

/** What a change of labels did, from what they are called. Nothing if there is nothing in it. */
export function saysLabels(
  { putOn = [], takeOff = [] }: What,
  names: Map<string, string>,
): string | undefined {
  const nameOf = (id: string) => names.get(id) ?? [];
  const plus = putOn.flatMap(nameOf);
  const less = takeOff.flatMap(nameOf);
  if (plus.length > 0 && less.length > 0) {
    return "Labels changed";
  }
  if (less.length > 0) {
    return `Taken off: ${both(less)}`;
  }
  return plus.length > 0 ? `Labelled ${both(plus)}` : undefined;
}

/** The same of several threads. */
export function saysLabelsOf(number: number, what: What, names: Map<string, string>): string {
  const threads = `${number} ${number === 1 ? "thread" : "threads"}`;
  const { putOn = [], takeOff = [] } = what;
  const nameOf = (id: string) => names.get(id) ?? [];
  if (putOn.length > 0 && takeOff.length > 0) {
    return `Labels changed on ${threads}`;
  }
  return takeOff.length > 0
    ? `Taken off ${threads}: ${both(takeOff.flatMap(nameOf))}`
    : `Labelled ${threads}: ${both(putOn.flatMap(nameOf))}`;
}

/** Why core didn't do something to a label that is, or was to be, called `name`. */
export function labelTrouble(error: unknown, name: string): string {
  if (error instanceof NameTaken) {
    return alreadyHave(name);
  }
  if (error instanceof TooMany) {
    return TOO_MANY;
  }
  if (error instanceof Wrong) {
    return "jmail can’t use that name.";
  }
  if (error instanceof NotThere) {
    return "That label isn’t there any more.";
  }
  if (error instanceof Unsure && !(error instanceof Busy)) {
    return "Couldn’t reach jmail. Try again.";
  }
  return "Something went wrong. Try again.";
}
