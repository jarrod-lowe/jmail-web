import {
  CONTACTS,
  type RulesAddress,
  newRulePath,
  rulesAt,
  rulesPath,
  type ThreadAddress,
  threadAt,
  threadPath,
} from "./address";
import { type BatchNow, type Before, openBatches } from "./batches";
import {
  type Change,
  hasWayBack,
  isAsAsked,
  isAt,
  isSameTimer,
  isUnmoved,
  type Mark,
  openChanges,
  opposite,
  type Page,
  reversed,
  toSend,
  type What,
} from "./changes";
import {
  type Account,
  type AccountRules,
  type Body,
  Busy,
  type Contact,
  type Core,
  type DefaultRule,
  type LabelName,
  Limited,
  type Message,
  type NewContact,
  NoAccount,
  NotThere,
  openCore,
  type Person,
  type Place,
  type ReadThread,
  type Rule,
  type SearchQuery,
  type Thread,
  type ThreadChange,
  type ThreadPage,
  Unsure,
  Wrong,
} from "./core";
import {
  type Answer,
  changesIn,
  type ContactsSeen,
  type Draft as ContactDraft,
  type Mistakes,
  inWords,
  matchIn,
  nameIn,
  openContacts,
  titleOf,
} from "./contacts";
import { dayOf, longDay, momentOf, type Zone } from "./days";
import {
  changesOf,
  contentOf,
  type Draft,
  isChanged,
  newDraft,
  openDraft,
  refused as withRefusals,
  type Start,
} from "./draft";
import { searchesIn, threadEntry, threadFrom } from "./entry";
import { accountsFor, isSearchable, keyOf, queryOf, type Wanted } from "./filters";
import { orderOf } from "./groups";
import {
  alreadyHave,
  isFlagged,
  type LabelChange,
  labelTrouble,
  MOST_ON_THREAD,
  openLabels,
  type OwnLabel,
  sameName,
  saysLabels,
  saysLabelsOf,
} from "./labels";
import {
  ALL,
  type Count,
  DAY,
  FLAGGED,
  isLabelList,
  type List,
  listAt,
  mayBeFound,
  NOW,
  placeName,
  SEARCH,
  SWEEP,
  WAITING,
} from "./lists";
import { type Live, openLive } from "./live";
import { type Browser, type Login, LoginEnded, openLogin } from "./login";
import { createPace } from "./pace";
import {
  openRules,
  type Refused,
  type RuleEdit,
  type RuleNames,
  type RulesSeen,
  type StartingSeen,
  type Way,
} from "./rules";
import { backTo, type Found, type Given, resultsIn, type Search, type Trouble } from "./search";
import { loadSettings } from "./settings";
import { newCopy, type Spot, spotFor } from "./starting";
import { openKeysSwitch } from "./keys-switch";
import { openStartingDot } from "./starting-dot";
import { rulesOn } from "./which";

/** An account as the user sees it, with the changes that core hasn't answered yet. */
export interface Listed {
  id: string;
  name: string;
  /** Where it is, and when a day starts there. */
  zone: Zone;
  /** How many threads its lists have. */
  counts: Count[];
  /** The labels that people made, in the order of their names. */
  labels: OwnLabel[];
  /** Its threads in the list that shows, or nothing if core hasn't given them yet. */
  page: Pick<ThreadPage, "threads" | "more"> | undefined;
  older: Older;
  /** Core is asked for them only for their page. */
  rules: RulesSeen;
  /** The same of these. */
  contacts: ContactsSeen;
  /** What to say of the threads if the list is Sweep, as only a few of them show at a time. */
  batch?: BatchNow | undefined;
  /** What became of the search in this account, if the list is that of a search. */
  found?: Found | undefined;
}

/** Where a thread is to go, and for a day, when its time comes. */
type MoveTo = Pick<What, "timer"> & { place: string };

/** What becomes of asking core for older ones, if they aren't there. */
export type Older = "loading" | "failed" | undefined;

/** A list, with the pages that core gave of it for each account, one after the other from the newest. */
interface Held {
  asked: number;
  pages: Record<string, ThreadPage[]>;
}

export interface LoggedIn {
  name: "loggedIn";
  /** The accounts as core last gave them, each with the first page of its Sweep. The changes since aren't in it. */
  given: Account[];
  /** When they were asked for, by the count of the changes. */
  asked: number;
  /** The lists that were looked at, by their IDs, also as core gave them. */
  lists: Record<string, Held>;
  /** Of the list that shows, by the account. */
  older: Record<string, Older>;
  /** The last answer whose counts can be used, as no change was on its way meanwhile. It is often the same one. */
  counted: Pick<LoggedIn, "given" | "asked">;
  places: Place[];
  /** The list that shows, or that the open thread goes back to. */
  list: List;
  /** The part of Waiting that was looked at last. */
  waiting: List;
  /** What was searched for since the login, by its key. It is kept so that going back to one doesn't search again. */
  searches: ReadonlyMap<string, Search>;
  /** The one that shows, or that was looked at last. */
  sought: Wanted | undefined;
  /** That search, if the list is its results. */
  search: Search | undefined;
  accounts: Listed[];
  /** When this screen began, as the times of the threads depend on it. */
  now: Date;
  refreshing: boolean;
  /** The ID of a list that couldn't be got again. */
  failed: string | undefined;
  /** Core tells the page of changes. False only once that has been missing for a while. */
  updating: boolean;
  /** What the user asked for that didn't happen. */
  problem: Told | undefined;
  /** What the user did last, for as long as it can be undone. */
  done: Done | undefined;
  /** How many threads each label is on, by its ID, or that it couldn't be got. Core is asked only while it shows. */
  onLabels: Record<string, number> | "failed" | undefined;
  /** The thread that shows in place of the list. */
  thread: OpenThread | undefined;
  /** The page of the rules, if it shows in place of the list. */
  rules: RulesAddress | undefined;
  /** The page of the contacts shows in place of the list. */
  isContacts: boolean;
  /** What core calls all that a rule is made of, for that page. */
  ruleNames: RuleNames;
  /** The rules that the user is changing and hasn't saved, by their paths. */
  drafts: ReadonlyMap<string, Draft>;
  /** The rules that a new account starts with, for that page. */
  starting: StartingSeen;
  /** Which starting rules core has now, if it says so. */
  startingVersion: string | undefined;
  /** There are starting rules that this browser hasn't shown yet, and that an account could have. */
  hasStartingDot: boolean;
  /** The keyboard shortcuts are on. */
  hasKeys: boolean;
  /** The open thread as it is now, once core has given it. */
  opened: Thread | undefined;
  /** Its messages that show as unseen, by their IDs. A new one that isn't in sight yet mostly doesn't. */
  unseen: ReadonlySet<string>;
}

/** Something to tell the user, perhaps about a thread. */
export interface Told {
  says: string;
  subject?: string;
}

export interface Done extends Told {
  /** Each line has another. */
  nth: number;
  /** The thread that it was done to. */
  at?: ThreadAddress;
  /** If it can be undone. */
  undo?: () => Promise<void>;
  /** The batches of Sweep before it, so that undoing it brings those back too. */
  before?: Before;
}

/** A thread that somebody chose in a list, as it is there. */
export interface Chosen {
  at: ThreadAddress;
  thread: Thread;
}

/** What somebody chose in the list of labels of a thread, or of several. It has only what is to change. */
export interface Picked {
  putOn: string[];
  takeOff: string[];
  /** The names of labels to make, and put on. */
  create: string[];
}

export type OpenThread = ThreadAddress &
  (
    | { state: "loading" | "failed" | "gone" }
    /**
     * `now` is when it came, as the times of its messages depend on it, and `asked` when it was asked for. `read` is what
     * core gave. `inSight` is `read` as it was when its newest message was last in sight, as what came in since may be
     * further down. `marks` has whether each message is seen, by its ID, as in `read` a message stays as it first came.
     * `match` is the message that a search found, by its ID, if the thread was opened from there and has it.
     */
    | {
        state: "shown";
        read: ReadThread;
        inSight: ReadThread;
        now: Date;
        asked: number;
        marks: ReadonlyMap<string, Mark>;
        match?: string | undefined;
        older?: Older;
      }
  );
type ShownThread = Extract<OpenThread, { state: "shown" }>;

/** Whether the open thread was marked seen: not yet, all of it, or only the messages that core has given. */
type Marked = "no" | "all" | "some";

/** What the page shows. */
export type Screen =
  | { name: "loading" }
  | { name: "loggedOut"; message?: string }
  | LoggedIn
  | { name: "unreachable"; canLogOut: boolean }
  | { name: "noAccount" };

export interface Session {
  screen: () => Screen;
  /** Calls back at each new screen. What it returns stops that. */
  subscribe: (listener: () => void) => () => void;
  /** Finds out what to show. Also for trying again. */
  open: () => Promise<void>;
  /** Gets the list that shows again, and all the counts. What there is still shows. */
  refresh: () => Promise<void>;
  /** Searches all mail, and shows what that finds. Nothing else but `refresh` and the two after this ever searches. */
  search: (wanted: Wanted) => void;
  /** Searches an account again for what shows, as it gave nothing. */
  searchAgain: (account: string) => Promise<void>;
  /** Searches an account for what is from before all that the search looked at. */
  searchBack: (account: string) => Promise<void>;
  /** Gets older threads of an account, for the list that shows. */
  older: (account: string) => Promise<void>;
  /** Gets older messages of the open thread. */
  olderMessages: () => Promise<void>;
  /** Goes to a page of the app. */
  go: (path: string) => void;
  /**
   * Leaves the open thread, back to the list that it was opened from, or to Sweep. From a rule that was opened from a
   * thread it goes back to that.
   */
  goBack: () => void;
  /** Gets the thread that is open again, from its newest messages. What is unseen stays so. */
  again: () => Promise<void>;
  /** Gets what a message of an account says. */
  body: (account: string, message: Message) => Promise<Body>;
  /** Gets links to files of a message of an account, or nothing for a file that is gone. */
  links: Core["links"];
  /** A message that came while its thread was open is in sight, and so is all that is above it. */
  cameInSight: (message: Message) => void;
  /** The user chose to see a suspect message of the open thread. */
  trust: (message: Message) => void;
  /** Marks a message of the open thread. */
  mark: (message: Message, seen: boolean) => Promise<void>;
  /** Marks the open thread unseen, and leaves it. */
  markUnseen: () => Promise<void>;
  /** Moves a thread of the list that shows. */
  move: (at: ThreadAddress, thread: Thread, place: string) => Promise<void>;
  /** Moves the open thread, and leaves it. */
  moveOpen: (place: string) => Promise<void>;
  /** Moves the open thread to where it waits until a day, such as `2027-01-08`, and goes back to the list. */
  putOffOpen: (day: string) => Promise<void>;
  /** Puts the flag on the open thread, or takes it off. */
  flag: () => Promise<void>;
  /** Changes the labels of a thread, with new ones made first. */
  label: (at: ThreadAddress, thread: Thread, picked: Picked) => Promise<void>;
  /** Moves the chosen threads. */
  moveAll: (chosen: Chosen[], place: string) => Promise<void>;
  /** Moves them to where they wait until a day, also if they wait for another. It starts in each account when it does there. */
  putOffAll: (chosen: Chosen[], day: string) => Promise<void>;
  /** Puts the flag on them all, or takes it off if they all have it. */
  flagAll: (chosen: Chosen[]) => Promise<void>;
  /** Marks them all seen, or unseen if none is unseen. */
  markAll: (chosen: Chosen[]) => Promise<void>;
  /** Changes the labels of the chosen threads, which are all of one account. */
  labelAll: (chosen: Chosen[], picked: Picked) => Promise<void>;
  /** Puts the mail that came in since into the batch that shows of an account's Sweep. */
  showNew: (account: string) => void;
  /** Leaves the threads of that batch for later, and shows the next. */
  leave: (account: string) => void;
  /** Makes a label. It gives why it couldn't, if so. */
  addLabel: (account: string, name: string) => Promise<string | undefined>;
  renameLabel: (account: string, id: string, name: string) => Promise<string | undefined>;
  /** Hides a label everywhere. It can be undone. */
  deleteLabel: (account: string, label: LabelName) => Promise<void>;
  /** Says whether the page shows how many threads each label is on. */
  countLabels: (shows: boolean) => void;
  /** Turns a rule on or off. */
  turnRule: (account: string, rule: Rule, isOn: boolean) => Promise<void>;
  /** Moves a rule one up or down in its list. */
  moveRule: (account: string, rule: Rule, way: Way) => Promise<void>;
  /** Deletes a rule. It can be undone. */
  deleteRule: (account: string, rule: Rule) => Promise<void>;
  /** Adds a copy of a starting rule. It can be undone. */
  addRule: (account: string, starting: DefaultRule) => Promise<void>;
  /** Changes a rule to the steps of its starting rule. It can be undone. */
  takeSteps: (account: string, rule: Rule, now: DefaultRule) => Promise<void>;
  /** Begins to change a rule. What the user does to it stays here until they save it or cancel. */
  editRule: (account: string, rule: Rule) => void;
  /**
   * Begins to make a rule in the list for an event, with what it has already if anything. An account has one at a time, by
   * `newRulePath`. It gives whether it began, as there can be one that isn't saved.
   */
  newRule: (account: string, when: string, place: Spot, has?: Start) => boolean;
  /** Gets what it takes to begin a rule away from the page of the rules. */
  getRulesOf: (account: string) => Promise<void>;
  /** Changes what isn't saved yet of the rule with this path. */
  changeDraft: (path: string, become: (draft: Draft) => Draft) => void;
  /** Saves what the user changed, or the new rule. It gives the path of the rule if core took it. It can be undone. */
  saveDraft: (path: string) => Promise<string | undefined>;
  /** Forgets what the user changed. */
  dropDraft: (path: string) => void;
  /** Leaves the steps of a rule as they are, so that those of its starting rule aren't offered again. */
  keepSteps: (account: string, rule: Rule, now: DefaultRule) => Promise<void>;
  /**
   * Adds a contact, or gives one what the user changed in it, and waits for core. It gives what is wrong, or what says
   * that it was done, with a way to undo that. That is for once the dialog is gone, as nobody hears what is behind it.
   */
  saveContact: (account: string, was: ContactDraft, now: NewContact) => Promise<SavedContact>;
  /** Deletes a contact. It can be undone. */
  deleteContact: (account: string, contact: Contact) => Promise<void>;
  /**
   * Puts the label of whoever is blocked on these contacts, and adds those without an ID. It waits for core, so that nobody
   * seems to be blocked who isn't. Saying so is for once the dialog is gone. With `isMoved` that also moves the open thread
   * to Spam, and leaves it. One undo takes back whatever happened of it all.
   */
  block: (
    account: string,
    targets: ContactDraft[],
    label: string,
    isMoved: boolean,
  ) => Promise<BlockedNow>;
  /** Takes that label off the contact that a sender's address belongs to. */
  unblock: (account: string, contact: Contact, label: OwnLabel, sender: Person) => Promise<void>;
  /** Says what the user asked for and didn't happen. */
  tell: (says: string) => void;
  /** Turns the keyboard shortcuts on or off, in this browser. */
  turnKeys: (isOn: boolean) => void;
  /** Takes back what the user did last. */
  undo: () => Promise<void>;
  /** The time to undo that is over. */
  forget: () => void;
  /** The user has taken note of what didn't happen. */
  dismiss: () => void;
  logIn: () => Promise<void>;
  logOut: () => Promise<void>;
}

/** What became of blocking somebody: why nobody was blocked, or what goes on with it and says so. */
export type BlockedNow = { why: string } | { say: () => Promise<void> };

/** What is said of contacts that change, by itself or with the move of a thread. */
interface Beside {
  /** What to say at once. */
  says: string;
  /** What really happened, once core has answered, and what didn't. */
  sent: Promise<{ says?: string; problem?: string }>;
  takeBack?: () => Beside;
}

/** What became of saving a contact. `id` is that of the contact then. */
export type SavedContact = { mistakes: Mistakes } | { id: string | undefined; say: () => void };

/** How long the page may hear nothing of changes before it says so. Most breaks are over sooner. */
const PATIENCE = 60_000;
/** Of an account that came since the search. */
const NOT_SEARCHED: Found = { trouble: { why: "failed" } };
const isGoingBack = ({ back }: Found) => back !== undefined && "asking" in back;
const LOGIN_FAILED = "Logging in didn't work. Try again.";

/** Why a move didn't happen, by what core or the app calls it. */
const NOT_MOVED: Record<string, string> = {
  conflict: "Something new came in, so this wasn’t moved",
  notFound: "This isn’t there any more, so it wasn’t moved",
  unsure: "Couldn’t reach jmail to move this",
};

/** The same of its labels. */
const NOT_LABELLED: Record<string, string> = {
  notFound: "This isn’t there any more, so its labels weren’t changed",
  tooManyLabels: `A thread can have up to ${MOST_ON_THREAD} labels, so nothing was changed on this`,
  unsure: "Couldn’t reach jmail to change the labels of this",
  // The app sends only labels that it has, so one was deleted on another device.
  wrong: "One of those labels isn’t there any more, so nothing was changed on this",
};

const notLabelled = (why: string) => NOT_LABELLED[why] ?? "Couldn’t change the labels of this";

/** Decides which screen to show, from the login and what core says. */
export function createSession(page: Document, browser: Browser): Session {
  const listeners = new Set<() => void>();
  let screen: Screen = { name: "loading" };
  let jmail: { login: Login; core: Core; live: Live } | undefined;
  let listening = false;
  let patience: ReturnType<typeof setTimeout> | undefined;
  const visible = () => page.visibilityState === "visible";
  const shows = () => visible() && screen.name === "loggedIn";
  /** What the page fetches by itself: the list, and the open thread. Neither waits for the other. */
  const pace = createPace(() => refresh(true), shows, mostPages);
  const threadPace = createPace(getOpened, shows);
  /** Counts what began, for the whole screen and for each part of the mail. */
  const turns = { screen: 0, again: 0, address: 0, list: 0, labels: 0 };
  const changes = openChanges();
  const batches = openBatches();
  /** The user is taking something back, so its threads may not all be there yet. */
  let isUndoing = false;
  const labels = openLabels(changes.tick);
  const rules = openRules(
    () => jmail?.core,
    // The app has words in one language so far, and the names are to be in the same.
    page.documentElement.lang || "en",
    redraw,
    (error) => endIfRefused(error, turns.screen),
  );
  const contacts = openContacts(
    () => jmail?.core,
    redraw,
    (error) => endIfRefused(error, turns.screen),
  );
  const entries = searchesIn(() => browser.sessionStorage);
  const startingDot = openStartingDot(browser.localStorage);
  const keys = openKeysSwitch(browser.localStorage);
  /** The last change to the labels of each account, as they go to core one after the other. */
  const queue = new Map<string, Promise<unknown>>();
  /** Whether the page shows how many threads each label is on. */
  let counting = false;
  let marked: Marked = "no";
  /** What `marked` was before the user got the open thread again, if they did. */
  let wasMarked: Marked | undefined;
  /**
   * The messages of the open thread that only the user marks from now on, by their IDs: those that they marked, and
   * those that had been in sight before they got the thread again.
   */
  const left = new Set<string>();
  /** The rules that the user is changing, by their paths. */
  const drafts = new Map<string, Draft>();
  /** The accounts whose contacts haven't changed since the app asked for them, as far as it heard. */
  const checked = new Set<string>();
  /** The rules that the open thread's page has asked the names of, by their IDs. */
  const namedRules = new Set<string>();

  function put(next: Screen): void {
    screen = next.name === "loggedIn" ? asShown(next) : next;
    if (next.name === "loggedOut") {
      changes.clear();
      batches.clear();
      labels.clear();
      rules.clear();
      contacts.clear();
      checked.clear();
      entries.forget();
      drafts.clear();
      startingDot.clear();
      // The next person here has no use for the address of a thread.
      browser.history.replaceState(null, "", "/");
    }
    // The one place that opens and closes the connection, so that it never outlives the login.
    if (next.name === "loggedIn") {
      jmail?.live.listen(next.given.map(({ liveChannel }) => liveChannel));
    } else {
      jmail?.live.listen([]);
      pace.stop();
      threadPace.stop();
    }
    for (const listener of listeners) {
      listener();
    }
  }

  /** Works out what the user sees, from what core gave and the changes since. */
  function asShown(next: LoggedIn): LoggedIn {
    const { given, asked, counted, lists, list, thread, searches, sought } = next;
    const now = list === SEARCH && sought ? searches.get(keyOf(sought)) : undefined;
    return {
      ...next,
      search: now,
      ruleNames: rules.names(),
      drafts: new Map([...drafts].filter(([, draft]) => !isDeleted(draft))),
      starting: rules.starting(),
      hasStartingDot: startingDot.shows(),
      hasKeys: keys.isOn(),
      accounts: given.map(({ id, name, counts, inbox, labels: named, timeZone, dayStartsAt }) => {
        // An account that is new has no earlier counts.
        const base = counted.given.find((one) => one.id === id);
        const came = base ? { ...base.inbox, asked: counted.asked } : { ...inbox, asked };
        const held = lists[list.id];
        const pages = held?.pages[id];
        const numbers = changes.counts(id, base ? base.counts : counts, came);
        const all = pages && joined(pages, held.asked);
        const listed = all && changes.list(id, list.id, all);
        const those = listed && {
          ...listed,
          threads: orderOf(list)?.arrange(listed.threads) ?? listed.threads,
        };
        const found = now && (now.found[id] ?? NOT_SEARCHED);
        return {
          id,
          name,
          zone: { timeZone, dayStartsAt },
          counts: numbers,
          labels: labels.of(id, named, asked),
          ...(those && all && list === SWEEP
            ? sweepNow(id, those.threads, all, numbers)
            : { page: now && found ? resultsNow(id, found, now.wanted) : those }),
          found,
          older: next.older[id],
          rules: rules.of(id),
          contacts: contacts.of(id),
        };
      }),
      opened: thread?.state === "shown" ? asOpened(thread) : undefined,
      unseen: new Set(
        thread?.state === "shown"
          ? unseenIn(thread)
              // The others are about to be marked seen, once they are in sight.
              .filter(
                (one) =>
                  one.suspect ||
                  left.has(one.id) ||
                  (marked !== "no" && thread.inSight.messages.includes(one)),
              )
              .map(({ id }) => id)
          : [],
      ),
    };
  }

  /** Only the batch shows of Sweep. What is older comes with a later one. */
  function sweepNow(account: string, threads: Thread[], given: Page, counts: Count[]) {
    const total = counts.find(({ list }) => list === SWEEP.id)?.total ?? threads.length;
    const now = batches.settle(account, { threads, given, total }, !isUndoing);
    return { page: { threads: now.threads, more: false }, batch: now.batch };
  }

  /**
   * The threads that a search found, as they are now, in core's order. One that doesn't fit the filters any more stays, but
   * not if it went to Trash or Spam and those weren't asked for.
   */
  function resultsNow(account: string, found: Found, { filters }: Wanted): Listed["page"] {
    if (!found.given) {
      return undefined;
    }
    const threads = resultsIn(found)
      .map(({ thread, asked }) => changes.thread({ account, thread: thread.id }, thread, asked))
      .filter(({ place }) => mayBeFound(place, filters.places));
    return { threads, more: false };
  }

  /** Those of these messages of the open thread that are unseen now. */
  function unseenIn(shown: ShownThread, messages = shown.read.messages): Message[] {
    const came = shown.read.messages.filter(({ direction }) => direction === "in");
    const unseen = changes.unseen(
      shown,
      came.flatMap(({ id }) => shown.marks.get(id) ?? []),
    );
    return messages.filter(({ id }) => unseen.has(id));
  }

  /** The open thread as it is now, but with only the messages that have been in sight. */
  function asOpened(shown: ShownThread): Thread {
    const now = changes.thread(shown, shown.read.thread, shown.asked);
    const { lastAt, arrived } = shown.inSight.thread;
    return { ...now, lastAt, arrived };
  }

  function opened(): ShownThread | undefined {
    const thread = screen.name === "loggedIn" ? screen.thread : undefined;
    return thread?.state === "shown" ? thread : undefined;
  }

  /** Gets the accounts, each with the first page of its Sweep, and the places. */
  async function getStartup(
    core: Core,
  ): Promise<Pick<LoggedIn, "given" | "asked" | "counted" | "places" | "startingVersion">> {
    const asked = changes.tick();
    const { accounts, places, startingVersion } = await core.startup();
    const came = { given: accounts, asked };
    const had = screen.name === "loggedIn" ? screen.counted : came;
    const counted = changes.quietSince(asked) ? came : had;
    return { ...came, counted, places, startingVersion };
  }

  /**
   * Gets the counts again, once no change is on its way, if the last ones can't be used, or if a thread changed that
   * they came without. While the page shows how many threads each label is on, it gets that again after any change.
   */
  function settleCounts(isAfterChange = true): void {
    if (screen.name !== "loggedIn" || !changes.quietSince(changes.tick())) {
      return;
    }
    const { counted, asked } = screen;
    if (
      (counting && isAfterChange) ||
      counted.asked < asked ||
      counted.given.some(({ id, inbox }) => changes.guessed(id, { ...inbox, asked: counted.asked }))
    ) {
      pace.changed();
    }
  }

  /** The pages that there are of an account's list. */
  const pagesOf = (list: List, account: string): ThreadPage[] =>
    (screen.name === "loggedIn" && screen.lists[list.id]?.pages[account]) || [];

  const labelsOf = (account: string): OwnLabel[] =>
    (screen.name === "loggedIn" && screen.accounts.find(({ id }) => id === account)?.labels) || [];

  /** Whether an account has a list. A label is of one account, and can be gone. */
  const has = (account: string, list: List) =>
    !isLabelList(list) || labelsOf(account).some(({ id }) => id === list.id);
  const isThere = (list: List) =>
    screen.name === "loggedIn" && screen.given.some(({ id }) => has(id, list));

  /** A page of a list. If its label isn't there any more, that is what the page is to show, and there is nothing. */
  async function getPage(
    core: Core,
    account: string,
    list: List,
    before?: string,
  ): Promise<ThreadPage | undefined> {
    try {
      return await core.list(account, list.id, before);
    } catch (error) {
      if (!(error instanceof NotThere) || !isLabelList(list)) {
        throw error;
      }
      labels.gone(account, list.id);
      redraw();
      return undefined;
    }
  }

  /** How many calls it takes to get the list that shows again, and Sweep with it. */
  function mostPages(): number {
    if (screen.name !== "loggedIn") {
      return 1;
    }
    const { given, list } = screen;
    return Math.max(
      1,
      ...given.flatMap(({ id }) => [list, SWEEP].map((one) => pagesOf(one, id).length)),
    );
  }

  /**
   * Gets a list for each account, and keeps it, unless a newer one is there. It has as many threads as there were, so
   * nothing that somebody scrolled to goes. Each page starts where the one before it ended, so none is missed between
   * two. `first` has the first pages, if they are there already. Of one that has an order of its own it gets
   * all.
   */
  async function getList(
    core: Core,
    list: List,
    first?: { asked: number; given: Account[] },
  ): Promise<void> {
    if (screen.name !== "loggedIn") {
      return;
    }
    const turn = turns.screen;
    const asked = first?.asked ?? changes.tick();
    const pages: Record<string, ThreadPage[]> = {};
    for (const { id, inbox } of first?.given ?? []) {
      pages[id] = [inbox];
    }
    const ids = (first?.given ?? screen.given).map(({ id }) => id).filter((id) => has(id, list));
    const isShort = (id: string) => {
      const got = pages[id];
      return (
        !got ||
        (got.at(-1)?.next !== undefined && (orderOf(list) || size(got) < size(pagesOf(list, id))))
      );
    };
    let isGone = false;
    // Somebody can get more of what there is meanwhile.
    for (let short = ids.filter(isShort); short.length > 0; short = ids.filter(isShort)) {
      await Promise.all(
        short.map(async (id) => {
          const got = pages[id] ?? [];
          const came = await getPage(core, id, list, got.at(-1)?.next);
          isGone ||= !came;
          pages[id] = came ? [...got, came] : got;
        }),
      );
      if (turn !== turns.screen || isGone) {
        return;
      }
    }
    if (asked > (screen.lists[list.id]?.asked ?? 0)) {
      put({ ...screen, lists: { ...screen.lists, [list.id]: { asked, pages } } });
    }
  }

  async function older(account: string): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail || screen.older[account] === "loading") {
      return;
    }
    const { core } = jmail;
    const { list } = screen;
    const mine = { ...turns };
    /** The list, if it is still the one that shows. */
    const now = () =>
      mine.screen === turns.screen && mine.list === turns.list && screen.name === "loggedIn"
        ? screen
        : undefined;
    const show = (become: Older, change: Partial<LoggedIn> = {}) => {
      const mail = now();
      if (mail) {
        put({ ...mail, ...change, older: { ...mail.older, [account]: become } });
      }
    };
    show("loading");
    try {
      let isMore = true;
      while (isMore) {
        const had = pagesOf(list, account);
        const next = had.at(-1)?.next;
        if (next === undefined) {
          break;
        }
        const got = await getPage(core, account, list, next);
        const mail = now();
        const held = mail?.lists[list.id];
        if (!got || !held) {
          return;
        }
        // If the list was got again meanwhile, it may end somewhere else.
        if (pagesOf(list, account) === had) {
          const pages = { ...held.pages, [account]: [...had, got] };
          const lists = { ...mail.lists, [list.id]: { ...held, pages } };
          // Those on a page may all have left the list, and there are still older ones.
          isMore = got.threads.length === 0;
          show("loading", { lists });
        }
      }
      show(undefined);
    } catch (error) {
      endIfRefused(error, mine.screen);
      show("failed");
    }
  }

  /**
   * Begins something that decides the screen. What began earlier can't change it any more, and what this gives
   * says whether it did.
   */
  function begin(): (next: Screen) => boolean {
    turns.screen += 1;
    const mine = turns.screen;
    return (next) => {
      const current = mine === turns.screen;
      if (current) {
        put(next);
      }
      return current;
    };
  }

  /**
   * The same for one part of the mail: getting again what there is, or what the address is for. They come without a
   * care for each other, and each changes only what is its own.
   */
  function beginPart(part: "again" | "address") {
    turns[part] += 1;
    const mine = { ...turns };
    const show = (change: Partial<LoggedIn>): boolean => {
      if (
        mine.screen === turns.screen &&
        mine[part] === turns[part] &&
        screen.name === "loggedIn"
      ) {
        put({ ...screen, ...change });
        return true;
      }
      return false;
    };
    const fail = (error: unknown, change: Partial<LoggedIn>) => {
      endIfRefused(error, mine.screen);
      show(change);
    };
    return { show, fail };
  }

  /** Leaves the mail if the login can't go on, and nothing else has begun since `turn`. */
  function endIfRefused(error: unknown, turn: number): void {
    const next = refused(error);
    if (next && turn === turns.screen) {
      begin()(next);
    }
  }

  async function connect(): Promise<NonNullable<typeof jmail>> {
    const settings = await loadSettings(page, browser.fetch);
    const login = openLogin(settings.login, browser, () => void open());
    const core = openCore(settings.api, login.token, browser.fetch);
    const live = openLive(settings.live, login.token, browser.WebSocket, {
      changed,
      listening: (all) => {
        listening = all;
        waitForUpdates();
      },
      ended: (error) => endIfRefused(error, turns.screen),
    });
    return { login, core, live };
  }

  async function open(): Promise<void> {
    const show = begin();
    show({ name: "loading" });
    try {
      jmail ??= await connect();
      const arrival = await jmail.login.finish();
      if (arrival === "leaving") {
        return;
      }
      if (jmail.login.loggedIn()) {
        const startup = await getStartup(jmail.core);
        const mail: LoggedIn = {
          name: "loggedIn",
          ...fresh(),
          ...startup,
          lists: { [SWEEP.id]: firstPages(startup) },
          older: {},
          list: SWEEP,
          waiting: WAITING.lists[0],
          searches: new Map(),
          sought: undefined,
          search: undefined,
          accounts: [],
          updating: true,
          problem: undefined,
          done: undefined,
          onLabels: undefined,
          thread: undefined,
          rules: undefined,
          isContacts: false,
          ruleNames: "loading",
          drafts: new Map(),
          starting: "loading",
          hasStartingDot: false,
          hasKeys: keys.isOn(),
          opened: undefined,
          unseen: new Set(),
        };
        if (show(mail)) {
          await arrive();
          void checkStarting();
        }
      } else if (arrival === "none") {
        show({ name: "loggedOut" });
      } else {
        const message = arrival === "cancelled" ? "You didn't finish logging in." : LOGIN_FAILED;
        show({ name: "loggedOut", message });
      }
    } catch (error) {
      show(refused(error) ?? { name: "unreachable", canLogOut: jmail !== undefined });
    }
  }

  /** What was searched for, by the entry of the browser's history that shows now. */
  const soughtHere = () =>
    browser.location.pathname === SEARCH.path ? entries.wantedOf(browser.history.state) : undefined;

  function search(given: Wanted): void {
    const wanted = { ...given, text: given.text.trim() };
    if (screen.name !== "loggedIn" || !isSearchable(wanted)) {
      return;
    }
    const key = keyOf(wanted);
    const here = soughtHere();
    if (here && keyOf(here) === key) {
      void refreshNow();
      return;
    }
    const searches = new Map(screen.searches);
    // The user asks for it anew, also if it is there from before.
    searches.delete(key);
    browser.history.pushState(entries.entry(wanted), "", SEARCH.path);
    put({ ...screen, searches, problem: undefined });
    void arrive();
  }

  async function searchAgain(account: string): Promise<void> {
    if (screen.name === "loggedIn" && jmail && screen.search) {
      await lookFor(jmail.core, screen.search.wanted, [account]);
    }
  }

  /** What became of a search in an account so far. */
  const foundIn = (key: string, account: string) =>
    screen.name === "loggedIn" ? screen.searches.get(key)?.found[account] : undefined;

  function keepFound(key: string, account: string, found: Found): void {
    const had = screen.name === "loggedIn" ? screen.searches.get(key) : undefined;
    if (screen.name === "loggedIn" && had) {
      const now = { ...had, found: { ...had.found, [account]: found } };
      put({
        ...screen,
        searches: new Map(screen.searches).set(key, now),
        ...(screen.search === had && { now: new Date() }),
      });
    }
  }

  /** The IDs of the accounts to search for this. */
  const accountsOf = ({ filters }: Wanted) =>
    screen.name === "loggedIn" ? accountsFor(filters, screen.accounts).map(({ id }) => id) : [];

  /**
   * Searches these accounts, each by itself, so that one that fails doesn't hide what the others gave. One that has no
   * answer yet isn't asked again meanwhile, and none is asked again by itself, as each search costs.
   */
  async function lookFor(core: Core, wanted: Wanted, accounts: string[]): Promise<void> {
    const turn = turns.screen;
    const key = keyOf(wanted);
    const before = accountsOf(wanted).length;
    await Promise.all(
      accounts.map(async (account) => {
        const had = foundIn(key, account);
        if (had?.asking !== undefined) {
          return;
        }
        const { trouble: _old, ...kept } = had ?? {};
        const asked = changes.tick();
        keepFound(key, account, { ...kept, asking: asked });
        const query = queryOf(wanted, labelsIn(account), new Date());
        const answer = await ask(core, account, query, asked);
        // The user may have logged out, or asked for the same anew.
        const now = foundIn(key, account);
        if (turn === turns.screen && now?.asking === asked) {
          const { asking: _done, ...rest } = now;
          keepFound(
            key,
            account,
            "why" in answer ? { ...rest, trouble: answer } : { given: answer },
          );
        }
      }),
    );
    // If the label that kept the others out turns out to be gone, they are part of the search after all.
    const others = accountsOf(wanted);
    if (turn === turns.screen && others.length > before) {
      const rest = others.filter((account) => !foundIn(key, account));
      await lookFor(core, wanted, rest);
    }
  }

  async function searchBack(account: string): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail || !screen.search) {
      return;
    }
    const turn = turns.screen;
    const key = keyOf(screen.search.wanted);
    const had = foundIn(key, account);
    const before = had && backTo(had);
    if (!had?.given || before === undefined || had.asking !== undefined || isGoingBack(had)) {
      return;
    }
    const { sent } = had.given;
    const asked = changes.tick();
    keepFound(key, account, { ...had, back: { asking: asked } });
    const query = { ...sent, filters: { ...sent.filters, before } };
    const answer = await ask(jmail.core, account, query, asked);
    const now = foundIn(key, account);
    // After a new search there is another end to go back from.
    if (turn === turns.screen && now?.back && "asking" in now.back && now.back.asking === asked) {
      const { back: _done, further = [], ...rest } = now;
      keepFound(
        key,
        account,
        "why" in answer
          ? { ...now, back: { trouble: answer } }
          : { ...rest, further: [...further, answer] },
      );
    }
  }

  /** The labels of an account that core knows, by their IDs. */
  const labelsIn = (account: string): ReadonlySet<string> => {
    const own = screen.name === "loggedIn" && screen.accounts.find(({ id }) => id === account);
    return new Set(own ? own.labels.filter(({ isNew }) => !isNew).map(({ id }) => id) : []);
  };

  /** Searches once, or finds out why it couldn't. Only if a label isn't there any more it searches again, without that. */
  async function ask(
    core: Core,
    account: string,
    sent: SearchQuery,
    asked: number,
  ): Promise<Given | Trouble> {
    const turn = turns.screen;
    try {
      return { ...(await core.search(account, sent)), sent, asked };
    } catch (error) {
      endIfRefused(error, turn);
      if (error instanceof NotThere && sent.filters?.labels && turn === turns.screen) {
        const rest = await withoutGoneLabels(core, account, sent);
        if (rest && turn === turns.screen) {
          return ask(core, account, rest, asked);
        }
      }
      return error instanceof Limited ? { why: "limited", until: error.until } : { why: "failed" };
    }
  }

  /** The same search without the labels that core doesn't have any more, or nothing if that changes nothing. */
  async function withoutGoneLabels(
    core: Core,
    account: string,
    { filters: { labels: wanted = [], ...filters } = {}, ...query }: SearchQuery,
  ): Promise<SearchQuery | undefined> {
    const turn = turns.screen;
    try {
      const there = new Set((await core.labels(account)).map(({ id }) => id));
      const gone = wanted.filter((id) => !there.has(id));
      if (gone.length === 0 || turn !== turns.screen) {
        return undefined;
      }
      for (const id of gone) {
        labels.gone(account, id);
      }
      redraw();
      const kept = wanted.filter((id) => there.has(id));
      const rest = { ...filters, ...(kept.length > 0 && { labels: kept }) };
      return { ...query, ...(Object.keys(rest).length > 0 && { filters: rest }) };
    } catch (error) {
      endIfRefused(error, turn);
      return undefined;
    }
  }

  /** For the button. */
  async function refreshNow(): Promise<void> {
    if (screen.name === "loggedIn" && !screen.refreshing) {
      await pace.now(() => refresh());
    }
  }

  /**
   * Gets the list that shows again. This is the only way to do so, whatever the reason, and `pace` says when. The page
   * says that it is refreshing, unless nobody asked for it. Then it leaves the results of a search alone.
   */
  async function refresh(quietly = false): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail) {
      return;
    }
    const { core } = jmail;
    const { list, thread, search: shown } = screen;
    const isBehind = thread !== undefined || screen.rules !== undefined || screen.isContacts;
    const wasThere = isThere(list);
    const { show, fail } = beginPart("again");
    const getSweep = async () => {
      const startup = await getStartup(core);
      const isShown = show(startup);
      settleCounts(false);
      if (isShown) {
        await getList(core, SWEEP, startup);
        void checkStarting();
      }
      // A label that was made on another device, or is back.
      if (isShown && !thread && !wasThere && isThere(list)) {
        await getList(core, list);
      }
    };
    if (!quietly) {
      show({ ...fresh(), refreshing: true, problem: undefined });
    }
    try {
      await Promise.all([
        getSweep(),
        // Sweep came with the accounts, or its first page did. Behind an open thread, a list is got when the user comes back to it.
        !thread && list !== SWEEP && list !== SEARCH && wasThere && getList(core, list),
        !quietly && !isBehind && shown && lookFor(core, shown.wanted, accountsOf(shown.wanted)),
        counting && getOnLabels(),
      ]);
      show(fresh());
    } catch (error) {
      fail(error, { ...fresh(), failed: list.id });
    }
  }

  /** Gets how many threads each label is on. */
  async function getOnLabels(): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail) {
      return;
    }
    const { core } = jmail;
    turns.labels += 1;
    const mine = { ...turns };
    const show = (onLabels: LoggedIn["onLabels"]) => {
      if (
        mine.screen === turns.screen &&
        mine.labels === turns.labels &&
        screen.name === "loggedIn"
      ) {
        put({ ...screen, onLabels });
      }
    };
    try {
      const all = await Promise.all(screen.given.map(({ id }) => core.labels(id)));
      show(Object.fromEntries(all.flat().map(({ id, total }) => [id, total])));
    } catch (error) {
      endIfRefused(error, mine.screen);
      show("failed");
    }
  }

  function countLabels(isShown: boolean): void {
    counting = isShown;
    if (isShown) {
      void getOnLabels();
    }
  }

  /** Says so if the page doesn't hear of changes, but only after a while. */
  function waitForUpdates(): void {
    clearTimeout(patience);
    if (listening) {
      sayUpdating(true);
    } else {
      patience = setTimeout(() => {
        // Coming back begins another wait.
        if (visible() && !listening) {
          sayUpdating(false);
        }
      }, PATIENCE);
    }
  }

  function sayUpdating(updating: boolean): void {
    if (screen.name === "loggedIn" && screen.updating !== updating) {
      put({ ...screen, updating });
    }
  }

  /** Core says that these threads changed, or with none, that any may have. */
  function changed(threads: string[]): void {
    pace.changed();
    if (threads.length === 0) {
      checked.clear();
      if (visible()) {
        void getContacts();
      }
    }
    const thread = screen.name === "loggedIn" && screen.thread;
    if (thread && (threads.length === 0 || threads.includes(thread.thread))) {
      threadPace.changed();
    }
  }

  /** Somebody looks at the page again. */
  function look(): void {
    jmail?.live.hurry();
    pace.look();
    if (opened()) {
      threadPace.look();
    }
    void getRules();
    void getContacts();
  }

  /** Gets the contacts of every account if their page shows, or those of the open thread's account. */
  async function getContacts(): Promise<void> {
    if (screen.name === "loggedIn" && screen.isContacts) {
      await Promise.all(screen.given.map(({ id }) => checkContacts(id)));
    }
    const shown = opened();
    if (shown) {
      await checkContacts(shown.account);
    }
  }

  async function checkContacts(account: string): Promise<void> {
    checked.add(account);
    await contacts.load(account);
    const seen = contacts.of(account);
    if (seen.state !== "shown" || seen.isOld) {
      checked.delete(account);
    }
  }

  /** Gets the rules and the names in them, if their page shows. Core doesn't say when they change. */
  async function getRules(): Promise<void> {
    if (screen.name === "loggedIn" && screen.rules) {
      await Promise.all([rules.loadNames(), lookAtStarting()]);
    }
  }

  /** Looks for something to offer, if core has other starting rules than this browser has shown. Nothing waits for it. */
  async function checkStarting(): Promise<void> {
    if (screen.name === "loggedIn" && startingDot.isDue(screen.startingVersion)) {
      await lookAtStarting();
    }
  }

  /** Gets the starting rules, and those of every account, and works out the dot. If their page shows by then, so do they. */
  async function lookAtStarting(): Promise<void> {
    if (screen.name !== "loggedIn") {
      return;
    }
    const ids = screen.given.map(({ id }) => id);
    const [starting] = await Promise.all([rules.loadStarting(), ...ids.map(rules.load)]);
    if (screen.name === "loggedIn") {
      startingDot.look(starting, ids.map(rules.of), screen.rules !== undefined);
      redraw();
    }
  }

  /** Gets the open thread again, or the rules. That isn't opening it, so it marks only what hasn't been in sight. */
  async function again(): Promise<void> {
    const shown = opened();
    if (shown && marked !== "no") {
      wasMarked = marked;
      for (const { id } of shown.inSight.messages) {
        left.add(id);
      }
    }
    await arrive(wasMarked);
  }

  /** Shows the page that the address is for, once somebody is logged in. `before` is what `marked` was, for a thread that was open already. */
  async function arrive(before?: Marked): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail) {
      return;
    }
    const { core } = jmail;
    const wanted = soughtHere();
    if (browser.location.pathname === SEARCH.path && !wanted) {
      // Somebody typed the address, or it is from before a log out. Nothing says what to search for.
      browser.history.replaceState(null, "", ALL.path);
    }
    const { pathname } = browser.location;
    const at = threadAt(pathname);
    const cameFrom = at ? threadFrom(browser.history.state) : {};
    const { show, fail } = beginPart("address");
    marked = "no";
    wasMarked = before;
    if (before === undefined) {
      left.clear();
    }
    threadPace.stop();
    namedRules.clear();
    const rulesPage = rulesAt(pathname);
    if (rulesPage) {
      const from = threadAt(String(browser.history.state));
      show({
        thread: undefined,
        rules: { ...rulesPage, ...(from && { from }) },
        isContacts: false,
      });
      await getRules();
      return;
    }
    const isContacts = pathname === CONTACTS;
    if (isContacts) {
      show({ thread: undefined, rules: undefined, isContacts });
      await getContacts();
      return;
    }
    const list = (at ? cameFrom.list : listAt(pathname)) ?? SWEEP;
    const waiting = WAITING.lists.includes(list) ? list : screen.waiting;
    if (list.id !== screen.list.id) {
      leaveList(screen);
    }
    if (wanted) {
      const key = keyOf(wanted);
      const accounts = accountsOf(wanted);
      const had = screen.searches.get(key);
      const now = had ?? {
        wanted,
        nth: changes.tick(),
        found: Object.fromEntries(accounts.map((id) => [id, {}])),
      };
      const searches = new Map(screen.searches).set(key, now);
      show({
        thread: undefined,
        rules: undefined,
        isContacts,
        list,
        waiting,
        sought: wanted,
        searches,
      });
      if (!had) {
        await lookFor(core, wanted, accounts);
      }
      return;
    }
    if (!at) {
      show({ thread: undefined, rules: undefined, isContacts, list, waiting });
      // Sweep comes with the accounts, so it is here already.
      if (list !== SWEEP) {
        try {
          await getList(core, list);
          show({ now: new Date(), failed: undefined });
        } catch (error) {
          fail(error, { failed: list.id });
        }
      }
      return;
    }
    show({
      thread: { ...at, state: "loading" },
      rules: undefined,
      isContacts,
      list,
      waiting,
      problem: undefined,
    });
    await threadPace.now(() => getThread(core, at, cameFrom.message));
  }

  /**
   * Leaves only the first page of the list that showed, so that it starts from its newest when it shows again. Sweep
   * keeps all, as its batch goes on, and so does one with an order of its own.
   */
  function leaveList(from: LoggedIn): void {
    turns.list += 1;
    const lists = { ...from.lists };
    const held = lists[from.list.id];
    if (held && from.list !== SWEEP && !orderOf(from.list)) {
      const pages: Held["pages"] = {};
      for (const [id, all] of Object.entries(held.pages)) {
        pages[id] = all.slice(0, 1);
      }
      lists[from.list.id] = { ...held, pages };
    }
    screen = { ...from, lists, older: {} };
  }

  /** Gets the open thread again. */
  async function getOpened(): Promise<void> {
    const shown = opened();
    if (shown && jmail) {
      const { account, thread } = shown;
      await getThread(jmail.core, { account, thread });
    }
  }

  /**
   * Gets the thread that is open. If it shows already, only what is new changes, and a failure changes nothing. `message` is
   * the one to open it at.
   */
  async function getThread(core: Core, at: ThreadAddress, message?: string): Promise<void> {
    const { show, fail } = beginPart("address");
    const asked = changes.tick();
    try {
      let given = await core.thread(at.account, at.thread);
      // If all of them are new, there may be others between them and those that show.
      while (given.next !== undefined && isApart(opened()?.read, given)) {
        given = withOlder(given, await core.thread(at.account, at.thread, given.next));
      }
      if (message !== undefined) {
        given = await downTo(core, at, given, message);
      }
      const before = opened();
      const read = before ? withNew(before.read, given) : given;
      const inSight = before?.inSight ?? read;
      const thread: ShownThread = {
        ...at,
        state: "shown",
        read,
        inSight,
        now: new Date(),
        asked,
        marks: withMarks(before?.marks, given, asked),
        match:
          before?.match ??
          (message !== undefined && hasMessage(given, message) ? message : undefined),
        older: before?.older,
      };
      if (show({ thread })) {
        if (!before) {
          markOpened();
          // The thread says who is blocked once they are there, and doesn't wait for them.
          if (!checked.has(at.account) || !listening) {
            void getContacts();
          }
        }
        nameRules();
      }
    } catch (error) {
      const isGone = error instanceof NotThere;
      const stays = opened() && !isGone;
      fail(error, stays ? {} : { thread: { ...at, state: isGone ? "gone" : "failed" } });
    }
  }

  /** Gets the rules if the open thread's page needs the name of one that it hasn't asked for yet. */
  function nameRules(): void {
    const thread = screen.name === "loggedIn" ? screen.opened : undefined;
    const account = opened()?.account;
    if (!thread || account === undefined) {
      return;
    }
    const wanted = rulesOn(thread, labelsOf(account)).filter((id) => !namedRules.has(id));
    for (const id of wanted) {
      namedRules.add(id);
    }
    if (wanted.length > 0) {
      void rules.load(account);
    }
  }

  async function olderMessages(): Promise<void> {
    const shown = opened();
    if (!shown || !jmail || shown.older === "loading") {
      return;
    }
    const { core } = jmail;
    const { account, thread } = shown;
    const turn = turns.screen;
    /** The thread, if it is still the one that is open. */
    const now = () => {
      const one = turn === turns.screen ? opened() : undefined;
      return one?.account === account && one.thread === thread ? one : undefined;
    };
    const show = (change: Partial<ShownThread>) => {
      const one = now();
      if (one && screen.name === "loggedIn") {
        put({ ...screen, thread: { ...one, ...change } });
      }
    };
    show({ older: "loading" });
    try {
      let isMore = true;
      while (isMore) {
        const next = now()?.read.next;
        if (next === undefined) {
          break;
        }
        const asked = changes.tick();
        const got = await core.thread(account, thread, next);
        const one = now();
        if (!one) {
          return;
        }
        if (one.read.next === next) {
          const read = withOlder(one.read, got);
          // Those on a page may all be there already.
          isMore = read.messages.length === one.read.messages.length;
          const marks = withMarks(one.marks, got, asked);
          show({ read, inSight: withOlder(one.inSight, got), marks });
          if (marked === "some") {
            markSeen(notIn(one.read, got.messages));
          }
        }
      }
      show({ older: undefined });
    } catch (error) {
      endIfRefused(error, turn);
      show({ older: "failed" });
    }
  }

  function cameInSight(message: Message): void {
    const shown = opened();
    if (screen.name !== "loggedIn" || !shown || shown.read.messages[0] !== message) {
      return;
    }
    put({ ...screen, thread: { ...shown, inSight: shown.read } });
    markSeen(notIn(shown.inSight, shown.read.messages));
  }

  /**
   * Changes some threads of one account in one request, and shows it at once. Then it shows what core answers, or for
   * each that has no answer, the thread as it was. Changes to one thread go to core one after the other. `undone` has
   * the changes that these take back, and what `ready` does comes before they are sent. It gives why core didn't do
   * each of them, if so.
   */
  async function changeThreads(
    account: string,
    together: Change[],
    { undone = [], ready }: { undone?: Change[]; ready?: () => Promise<void> } = {},
  ): Promise<(string | undefined)[]> {
    if (!jmail) {
      return together.map(() => "failed");
    }
    const { core } = jmail;
    const turn = turns.screen;
    const before = together.flatMap(({ at }) => changes.before(at)?.sent ?? []);
    const send = async () => {
      await Promise.allSettled(before);
      await ready?.();
      const wanted: ThreadChange[] = [];
      for (const change of together) {
        const { at, shown, what } = change;
        const back = undone.find(isAt(at));
        if (back?.result && isUnmoved(back)) {
          // It didn't happen, so there is nothing to undo.
          change.result = back.result;
        } else if (what.only) {
          const { messages } = what.only;
          const thread = await core.mark(account, at.thread, messages, what.seen === true);
          change.result = { id: at.thread, thread };
        } else if (!isEmpty(what)) {
          // The user knows of no more than core's answer to the change that this undoes.
          wanted.push(toSend(change, back ? (changes.answered(at) ?? shown) : shown));
        }
      }
      if (wanted.length === 0) {
        return;
      }
      for (const result of await core.modify(account, wanted)) {
        const change = together.find(({ at }) => at.thread === result.id);
        if (change) {
          change.result = result;
        }
      }
    };
    const sent = send();
    for (const change of together) {
      change.sent = sent;
    }
    changes.begin(together);
    redraw();
    let trouble: string | undefined;
    try {
      await sent;
    } catch (error) {
      trouble = troubleOf(error);
      endIfRefused(error, turn);
    }
    if (screen.name !== "loggedOut") {
      changes.end(together);
      for (const { what, result } of together) {
        if (what.place !== undefined && result?.thread?.place === SWEEP.id) {
          batches.stayed(account, result.thread);
        }
      }
    }
    redraw();
    settleCounts();
    if (trouble !== undefined && together.length > 1) {
      // Core may have done some of them.
      pace.changed();
    }
    return together.map(({ result }) => trouble ?? result?.problem);
  }

  /** Does something to a thread and says so, or says why it didn't happen. */
  async function act({
    change,
    undone,
    ready,
    line,
    notDone,
    beside,
  }: {
    change: Change;
    /** The change that this takes back. */
    undone?: Change;
    ready?: () => Promise<void>;
    /** What to say, from the thread as it is then. */
    line: (now: Thread) => Omit<Done, "nth" | "at"> | undefined;
    /** What to say of a thread that didn't change, by what core or the app calls the reason. */
    notDone: (why: string) => string;
    /** What else is happening. */
    beside?: {
      /** Waits for it, and gives what of it didn't happen. */
      over: () => Promise<string | undefined>;
      /** What to say of it if the thread didn't change. */
      line: () => Omit<Done, "nth"> | undefined;
    };
  }): Promise<void> {
    if (screen.name !== "loggedIn") {
      return;
    }
    const turn = turns.screen;
    const { at, shown } = change;
    const before = sweepBefore([change]);
    const say = (now: Thread): Done | undefined => {
      const told = line(now);
      return told && { ...told, nth: changes.tick(), at, before };
    };
    const sending = changeThreads(at.account, [change], {
      ...(undone && { undone: [undone] }),
      ...(ready && { ready }),
    });
    const mine = say(changes.thread(at, shown, 0));
    put({ ...screen, done: mine ?? screen.done, problem: undefined });
    const [[why], trouble] = await Promise.all([sending, beside?.over()]);
    if (turn !== turns.screen || screen.name !== "loggedIn") {
      return;
    }
    if (trouble !== undefined) {
      put({ ...screen, problem: { says: trouble } });
    }
    const isLast = mine !== undefined && screen.done === mine;
    if (why !== undefined && (isLast || screen.done === undefined)) {
      batches.back(before);
    }
    if (why === undefined) {
      const { thread } = change.result ?? {};
      if (isLast) {
        put({ ...screen, done: thread && say(thread) });
      }
      return;
    }
    const other = isLast ? beside?.line() : undefined;
    const says = [trouble, notDone(why)].filter((one) => one !== undefined).join(" ");
    put({
      ...screen,
      done: isLast ? other && { ...other, nth: changes.tick() } : screen.done,
      // If the user has changed it again, that counts, and what becomes of it is still to come.
      problem: changes.before(at) ? screen.problem : { says, subject: shown.subject },
    });
  }

  /**
   * The batches that these changes take threads from. If core does none of them, they come back, unless the user has
   * done something else since.
   */
  const sweepBefore = (together: Change[]) =>
    batches.now(
      together.flatMap(({ at, what, shown }) =>
        what.place !== undefined && shown.place === SWEEP.id ? [at.account] : [],
      ),
    );

  const isOpenTo = (id: string) =>
    screen.name === "loggedIn" && screen.places.some((one) => one.id === id && one.canMoveTo);

  const accountOf = (id: string) =>
    screen.name === "loggedIn" ? screen.given.find((one) => one.id === id) : undefined;

  /** What puts a thread of an account off until a day. Its rules read `next`, and those that it began with move it there. */
  function untilDay(account: string, day: string): MoveTo {
    const zone = accountOf(account);
    return {
      place: DAY.id,
      ...(zone && { timer: { at: momentOf(day, zone), values: { next: { id: NOW.id } } } }),
    };
  }

  /**
   * Moves a thread, and says so. With `undone`, that is the move that this takes back. What is said and undone with it is
   * `beside`.
   */
  async function moveTo(
    at: ThreadAddress,
    shown: Thread,
    to: MoveTo,
    undone?: Change,
    beside?: Beside,
  ): Promise<void> {
    const change: Change = { at, what: undone ? reversed(undone) : to, shown };
    const back = () =>
      moveTo(
        at,
        changes.thread(at, shown, 0),
        { place: shown.place },
        change,
        beside?.takeBack?.(),
      );
    const alone = beside?.takeBack && (() => sayOf(beside.takeBack));
    let other = beside?.says;
    const isOther = (now: Thread) =>
      now.place !== shown.place || !isSameTimer(now.timer, shown.timer);
    await act({
      change,
      ...(undone && {
        undone,
        // Only once the move is over is it known whether a rule marked the thread seen.
        ready: async () => {
          change.what = reversed(undone);
          redraw();
        },
      }),
      line: (now) => {
        const where = whereTo(shown, to.place, now, undone !== undefined, accountOf(at.account));
        const canGoBack = !undone && isOther(now) && isOpenTo(shown.place) && hasWayBack(change);
        const way = canGoBack ? back : alone;
        return {
          says: beside ? [other, where.says].filter(Boolean).join(". ") : where.says + where.why,
          subject: shown.subject,
          ...(way && { undo: way }),
        };
      },
      notDone: (why) => NOT_MOVED[why] ?? "Couldn’t move this",
      ...(beside && {
        beside: {
          over: async () => {
            const { says, problem } = await beside.sent;
            other = says;
            return problem;
          },
          line: () =>
            other === undefined ? undefined : { says: other, ...(alone && { undo: alone }) },
        },
      }),
    });
  }

  const move = (at: ThreadAddress, shown: Thread, place: string) => moveTo(at, shown, { place });

  const moveOpen = (place: string) => moveOpenTo(() => ({ place }));
  const putOffOpen = (day: string) => moveOpenTo((account) => untilDay(account, day));

  async function moveOpenTo(whereFor: (account: string) => MoveTo): Promise<void> {
    const shown = opened();
    if (shown) {
      const { account, thread } = shown;
      const done = moveTo({ account, thread }, asOpened(shown), whereFor(account));
      goBack();
      await done;
    }
  }

  /** The button says what it did, so there is no line for it. */
  async function flag(): Promise<void> {
    const now = opened();
    if (now) {
      const { account, thread } = now;
      const shown = asOpened(now);
      const isOn = isFlagged(shown);
      await act({
        change: {
          at: { account, thread },
          what: isOn ? { takeOff: [FLAGGED.id] } : { putOn: [FLAGGED.id] },
          shown,
        },
        line: () => undefined,
        notDone: () => (isOn ? "Couldn’t take the flag off this" : "Couldn’t flag this"),
      });
    }
  }

  async function label(
    at: ThreadAddress,
    shown: Thread,
    { putOn, takeOff, create }: Picked,
  ): Promise<void> {
    const { names, fresh: made, ready: making } = makeLabels(at.account, create);
    const change: Change = {
      at,
      what: { putOn: [...putOn, ...made], takeOff },
      shown,
    };
    if (isEmpty(change.what)) {
      return;
    }
    const ready = async () => {
      const ids = await making();
      change.what = { putOn: [...putOn, ...ids], takeOff };
      redraw();
    };
    const said = (what: What) => {
      const says = saysLabels(what, names);
      return says === undefined ? undefined : { says };
    };
    const takeBack = async () => {
      const back: Change = {
        at,
        what: opposite(change.what),
        shown: changes.thread(at, shown, 0),
      };
      await act({
        change: back,
        undone: change,
        // A new label has its ID only once that change is over.
        ready: async () => {
          back.what = opposite(change.what);
        },
        line: () => said(back.what),
        notDone: notLabelled,
      });
    };
    await act({
      change,
      ...(made.length > 0 && { ready }),
      line: () => {
        const line = said(change.what);
        return line && { ...line, undo: takeBack };
      },
      notDone: notLabelled,
    });
  }

  /**
   * Does something to the chosen threads, with one request for each account, and says so in one line. The line also says
   * how many core didn't do it to, and why. "Undo" takes it back for those that changed, each to what it was itself.
   */
  async function actOnAll({
    together,
    undone = [],
    ready,
    line,
  }: {
    together: Change[];
    /** The changes that these take back. */
    undone?: Change[];
    ready?: () => Promise<void>;
    /** What to say of those that it was done to. */
    line: Line;
  }): Promise<void> {
    const [first] = together;
    if (screen.name !== "loggedIn" || !first) {
      return;
    }
    const turn = turns.screen;
    const isOne = together.length === 1;
    const before = sweepBefore(together);
    /** `done` has what was done as asked, and `more` says the rest. */
    const say = (done: Change[], more: string[], changedOnes: Change[]): Done => ({
      ...(more.length === 0
        ? line(done, isOne)
        : { says: [...(done.length > 0 ? [line(done, false).says] : []), ...more].join(". ") }),
      nth: changes.tick(),
      at: first.at,
      before,
      ...(undone.length === 0 &&
        changedOnes.some(canUndo) && { undo: () => undoAll(changedOnes.filter(canUndo), line) }),
    });
    const accounts = [...new Set(together.map(({ at }) => at.account))];
    const sending = Promise.all(
      accounts.map(async (account) => {
        const those = together.filter(({ at }) => at.account === account);
        const whys = await changeThreads(account, those, { undone, ...(ready && { ready }) });
        return those.map((change, nth) => ({ change, why: whys[nth] }));
      }),
    );
    const mine = say(together, [], together);
    put({ ...screen, done: mine, problem: undefined });
    const answers = (await sending).flat();
    if (turn !== turns.screen || screen.name !== "loggedIn") {
      return;
    }
    const wanted = answers.filter(({ change }) => {
      const took = undone.find(isAt(change.at));
      // A label that couldn't be made may have left nothing to do.
      return !(took && isUnmoved(took)) && !isEmpty(change.what);
    });
    const isDone = wanted.filter(({ change, why }) => why === undefined && isAsAsked(change));
    const others = wanted.filter(
      // If the user has changed it again, that counts, and what becomes of it is still to come.
      (one) => !isDone.includes(one) && !changes.before(one.change.at),
    );
    const stayed = saysStayed(others);
    const changedOnes = wanted
      .filter(({ change, why }) => why === undefined && !isUnmoved(change))
      .map(({ change }) => change);
    const isLast = screen.done === mine;
    if (isLast || screen.done === undefined) {
      const moved = new Set(changedOnes.map(({ at }) => at.account));
      batches.back(new Map([...before].filter(([account]) => !moved.has(account))));
    }
    if (isLast && changedOnes.length > 0) {
      const now = say(
        isDone.map(({ change }) => change),
        stayed,
        changedOnes,
      );
      put({ ...screen, done: now.says === mine.says ? mine : now });
      return;
    }
    put({
      ...screen,
      done: isLast ? undefined : screen.done,
      problem: stayed.length > 0 ? { says: stayed.join(". ") } : screen.problem,
    });
  }

  const canUndo = (change: Change) =>
    hasWayBack(change) && (change.what.place === undefined || isOpenTo(change.shown.place));

  async function undoAll(done: Change[], line: Line): Promise<void> {
    const backs = done.map((change) => ({
      change,
      back: {
        at: change.at,
        what: reversed(change),
        shown: changes.thread(change.at, change.shown, 0),
      },
    }));
    await actOnAll({
      together: backs.map(({ back }) => back),
      undone: done,
      // Only once that change is over does a new label have its ID, and is it known whether a rule marked a thread seen.
      ready: async () => {
        for (const { change, back } of backs) {
          back.what = reversed(change);
        }
        redraw();
      },
      line,
    });
  }

  async function moveAll(chosen: Chosen[], place: string): Promise<void> {
    const [first, ...rest] = chosen.filter(({ thread }) => thread.place !== place);
    if (first && rest.length === 0) {
      await move(first.at, first.thread, place);
    } else if (first) {
      await actOnAll({
        together: [first, ...rest].map(({ at, thread }) => ({
          at,
          what: { place },
          shown: thread,
        })),
        line: named((done, number) => {
          const places = new Set(done.map(({ what }) => what.place ?? ""));
          const [to = ""] = places;
          // Only what is taken back can go to more than one place.
          return places.size > 1
            ? `Moved${number} back`
            : `Moved${number}${to === place ? "" : " back"} to ${placeName(to) ?? "another place"}`;
        }),
      });
    }
  }

  async function putOffAll(chosen: Chosen[], day: string): Promise<void> {
    const [first, ...rest] = chosen;
    if (first && rest.length === 0) {
      await moveTo(first.at, first.thread, untilDay(first.at.account, day));
    } else if (first) {
      const together = chosen.map(({ at, thread }) => ({
        at,
        what: untilDay(at.account, day),
        shown: thread,
      }));
      const zone = accountOf(first.at.account);
      const until = zone ? ` until ${longDay(day, new Date(), zone)}` : "";
      await actOnAll({
        together,
        line: named((done, number) =>
          // The same line is for taking it back.
          done.every((one) => together.some(({ what }) => what === one.what))
            ? `Put off${number}${until}`
            : `Moved${number} back`,
        ),
      });
    }
  }

  function showNew(account: string): void {
    batches.showNew(account);
    redraw();
  }

  function leave(account: string): void {
    if (screen.name !== "loggedIn") {
      return;
    }
    const threads = screen.accounts.find(({ id }) => id === account)?.page?.threads ?? [];
    const [first, ...rest] = threads;
    if (!first) {
      return;
    }
    const before = batches.now([account]);
    batches.leave(account);
    put({
      ...screen,
      problem: undefined,
      done: {
        says: `Left${rest.length > 0 ? ` ${threads.length}` : ""} in Sweep for later`,
        ...(rest.length === 0 && { subject: first.subject }),
        nth: changes.tick(),
        at: { account, thread: first.id },
        before,
        // Core doesn't know of it, so the batch is all there is to put back.
        undo: async () => forget(),
      },
    });
  }

  async function flagAll(chosen: Chosen[]): Promise<void> {
    const without = chosen.filter(({ thread }) => !isFlagged(thread));
    const what = without.length > 0 ? { putOn: [FLAGGED.id] } : { takeOff: [FLAGGED.id] };
    await actOnAll({
      together: (without.length > 0 ? without : chosen).map(({ at, thread }) => ({
        at,
        what,
        shown: thread,
      })),
      line: named(([one], number) =>
        one?.what.putOn?.length ? `Flagged${number}` : `Took the flag off${number}`,
      ),
    });
  }

  async function markAll(chosen: Chosen[]): Promise<void> {
    const unseen = chosen.filter(({ thread }) => !thread.seen);
    const seen = unseen.length > 0;
    await actOnAll({
      together: (seen ? unseen : chosen).map(({ at, thread }) => ({
        at,
        what: { seen },
        shown: thread,
      })),
      line: named(([one], number) => `Marked${number} as ${one?.what.seen ? "seen" : "unseen"}`),
    });
  }

  async function labelAll(chosen: Chosen[], picked: Picked): Promise<void> {
    const [first, ...rest] = chosen;
    if (!first) {
      return;
    }
    if (rest.length === 0) {
      await label(first.at, first.thread, picked);
      return;
    }
    const { account } = first.at;
    const { names, fresh: made, ready } = makeLabels(account, picked.create);
    /** Only what isn't so already, so that "Undo" leaves the rest alone. */
    const whatFor = (thread: Thread, more: string[]): What => {
      const had = new Set(thread.labels.map(({ id }) => id));
      return {
        putOn: [...picked.putOn.filter((id) => !had.has(id)), ...more],
        takeOff: picked.takeOff.filter((id) => had.has(id)),
      };
    };
    const together = chosen
      .map(({ at, thread }): Change => ({ at, what: whatFor(thread, made), shown: thread }))
      .filter(({ what }) => !isEmpty(what));
    await actOnAll({
      together,
      ...(made.length > 0 && {
        ready: async () => {
          const ids = await ready();
          for (const change of together) {
            change.what = whatFor(change.shown, ids);
          }
          redraw();
        },
      }),
      line: (done) => {
        const putOn = [...new Set(done.flatMap(({ what }) => what.putOn ?? []))];
        const takeOff = [...new Set(done.flatMap(({ what }) => what.takeOff ?? []))];
        return { says: saysLabelsOf(done.length, { putOn, takeOff }, names) };
      },
    });
  }

  /** Makes labels. Core gives each its ID, so until then it shows with one of the app's own. */
  function makeLabels(account: string, create: string[]) {
    const names = new Map(labelsOf(account).map(({ id, name }) => [id, name]));
    const making = create.map((name) => {
      const id = newId();
      names.set(id, name);
      return { id, name, made: makeLabel(account, id, name) };
    });
    /** Waits for core, and gives the IDs of those that it made. It says why if it didn't make one. */
    const ready = async (): Promise<string[]> => {
      const made = await Promise.all(making.map((one) => one.made));
      const ids: string[] = [];
      for (const [nth, { id, why }] of made.entries()) {
        if (id !== undefined) {
          names.set(id, making[nth]?.name ?? "");
          ids.push(id);
        } else if (screen.name === "loggedIn") {
          put({ ...screen, problem: { says: why ?? "" } });
        }
      }
      return ids;
    };
    return { names, fresh: making.map(({ id }) => id), ready };
  }

  /** Changes a label, and shows it at once, as `changeThreads` does. It gives the label's ID, or why it didn't happen. */
  async function changeLabel(
    change: LabelChange,
    called: string,
    send: (core: Core) => Promise<LabelName | undefined>,
  ): Promise<{ id?: string; why?: string }> {
    if (!jmail) {
      return { why: labelTrouble(undefined, called) };
    }
    const { core } = jmail;
    const { account, id } = change;
    const turn = turns.screen;
    const before = queue.get(account);
    const sent = (async () => {
      await before;
      return send(core);
    })();
    queue.set(
      account,
      sent.catch(() => undefined),
    );
    labels.begin(change);
    redraw();
    let now: Pick<LabelChange, "id" | "name"> | undefined;
    let why: string | undefined;
    try {
      now = (await sent) ?? { id, name: undefined };
    } catch (error) {
      why = labelTrouble(error, called);
      if (error instanceof NotThere) {
        now = { id, name: undefined };
      }
      endIfRefused(error, turn);
    }
    if (screen.name !== "loggedOut") {
      labels.end(change, now);
    }
    redraw();
    settleCounts();
    return why === undefined ? { id: now?.id ?? id } : { why };
  }

  const newId = () => `lb_new${changes.tick()}`;
  const makeLabel = (account: string, id: string, name: string) =>
    changeLabel({ account, id, name, isNew: true }, name, (core) =>
      core.createLabel(account, name),
    );

  async function addLabel(account: string, name: string): Promise<string | undefined> {
    const { why } = await makeLabel(account, newId(), name);
    return why;
  }

  async function renameLabel(
    account: string,
    id: string,
    name: string,
  ): Promise<string | undefined> {
    const { why } = await changeLabel({ account, id, name }, name, (core) =>
      core.renameLabel(account, id, name),
    );
    return why;
  }

  /** Does something to a label or a rule and says so, or says why it didn't happen, which it gives too. */
  async function sayAndDo(
    line: Omit<Done, "nth">,
    send: () => Promise<{ why?: string }>,
    notDone: (why: string) => string = (why) => why,
  ): Promise<string | undefined> {
    const turn = turns.screen;
    const mine: Done = { ...line, nth: changes.tick() };
    const sending = send();
    show({ done: mine, problem: undefined });
    const { why } = await sending;
    if (why !== undefined && turn === turns.screen && screen.name === "loggedIn") {
      show({
        done: screen.done === mine ? undefined : screen.done,
        problem: { says: notDone(why) },
      });
    }
    return why;
    function show(change: Pick<LoggedIn, "done" | "problem">): void {
      if (screen.name === "loggedIn") {
        put({ ...screen, ...change });
      }
    }
  }

  async function deleteLabel(account: string, { id, name }: LabelName): Promise<void> {
    await sayAndDo(
      {
        says: `Deleted the label “${name}”. No mail was deleted`,
        undo: () => restoreLabel(account, { id, name }),
      },
      () =>
        changeLabel({ account, id, name: undefined }, name, async (core) => {
          await core.deleteLabel(account, id);
          return undefined;
        }),
      (why) => `“${name}” wasn’t deleted. ${why}`,
    );
  }

  async function restoreLabel(account: string, { id, name }: LabelName): Promise<void> {
    const taken = `You have another label called “${name}” now, so the deleted one wasn’t brought back.`;
    const isTaken = labelsOf(account).some((one) => one.id !== id && sameName(one.name, name));
    if (isTaken && screen.name === "loggedIn") {
      // The line stays, so it can still be undone once the other has a new name.
      put({ ...screen, problem: { says: taken } });
      return;
    }
    await sayAndDo(
      { says: `Brought back the label “${name}”` },
      () => changeLabel({ account, id, name }, name, (core) => core.restoreLabel(account, id)),
      (why) => (why === alreadyHave(name) ? taken : `“${name}” wasn’t brought back. ${why}`),
    );
  }

  /** Its button says what it did, so only what didn't happen gets a line. */
  async function changeRule(changing: Promise<string | undefined>): Promise<void> {
    const turn = turns.screen;
    dismiss();
    const why = await changing;
    if (why !== undefined && turn === turns.screen) {
      tell(why);
    }
  }

  async function deleteRule(account: string, rule: Rule): Promise<void> {
    const spot = rules.spotOf(account, rule);
    let isUndone = false;
    const line = {
      says: saysDeleted(rule),
      undo: () => {
        isUndone = true;
        return restoreRule(account, rule, spot);
      },
    };
    await sayAndDo(line, async () => {
      const why = await rules.remove(account, rule);
      // If it is to come back anyway, nobody has to know that it never went.
      return why === undefined || isUndone ? {} : { why };
    });
  }

  async function restoreRule(account: string, rule: Rule, spot: Spot): Promise<void> {
    const turn = turns.screen;
    const why = await sayAndDo({ says: `Brought back the rule “${rule.name}”` }, async () => {
      const problem = await rules.putBack(account, rule, spot);
      return problem === undefined ? {} : { why: problem };
    });
    if (why === undefined || turn !== turns.screen) {
      return;
    }
    if (screen.name === "loggedIn" && !screen.done) {
      // Nothing else has the rule any more, so the user can try again, unless they have done something else since.
      const tryAgain = () => restoreRule(account, rule, spot);
      put({ ...screen, done: { says: saysDeleted(rule), nth: changes.tick(), undo: tryAgain } });
    }
  }

  async function addRule(account: string, starting: DefaultRule): Promise<void> {
    const all = rules.starting();
    const known = rules.of(account);
    if (typeof all !== "object" || known.state !== "shown") {
      return;
    }
    const { lists } = known.rules;
    const rule = newCopy(starting, lists);
    await doToRule(
      {
        says: `Added the rule “${rule.name}”`,
        undo: () =>
          doToRule({ says: `Took out the rule “${rule.name}” again` }, () =>
            rules.takeOut(account, rule),
          ),
      },
      () => rules.add(account, rule, spotFor(starting, lists, all)),
    );
    await getLabelsOf(account, rule);
  }

  async function takeSteps(account: string, rule: Rule, now: DefaultRule): Promise<void> {
    await doToRule(
      {
        says: `Changed the steps of “${rule.name}”`,
        undo: () =>
          doToRule({ says: `Brought back the steps of “${rule.name}”` }, () =>
            rules.takeBack(account, rule, now),
          ),
      },
      () => rules.take(account, rule, now),
    );
    await getLabelsOf(account, now);
  }

  /** Whether another device deleted the rule that the user is changing. */
  function isDeleted({ account, was }: Draft): boolean {
    const known = rules.of(account);
    return (
      was !== undefined &&
      known.state === "shown" &&
      !everyRule(known.rules.lists).some(({ id }) => id === was.id)
    );
  }

  function editRule(account: string, rule: Rule): void {
    drafts.set(rulesPath({ at: { account, rule: rule.id } }), openDraft(account, rule));
    redraw();
  }

  function newRule(...[account, when, place, start]: Parameters<Session["newRule"]>): boolean {
    const path = newRulePath(account);
    const had = drafts.get(path);
    if (had && isChanged(had)) {
      return false;
    }
    drafts.set(path, newDraft(account, when, place, start));
    redraw();
    return true;
  }

  async function getRulesOf(account: string): Promise<void> {
    await Promise.all([rules.loadNames(), rules.load(account)]);
  }

  /** What is on its way to core stays as it was sent. */
  function changeDraft(path: string, become: (draft: Draft) => Draft): void {
    const draft = drafts.get(path);
    if (draft && !draft.isSaving) {
      drafts.set(path, become(draft));
      redraw();
    }
  }

  function dropDraft(path: string): void {
    drafts.delete(path);
    redraw();
  }

  async function saveDraft(path: string): Promise<string | undefined> {
    const draft = drafts.get(path);
    if (!draft || draft.isSaving) {
      return undefined;
    }
    if (draft.was && !isChanged(draft)) {
      dropDraft(path);
      return path;
    }
    const turn = turns.screen;
    const sent = { ...draft, isSaving: true, problem: undefined };
    drafts.set(path, sent);
    dismiss();
    const answer = await sendDraft(draft);
    if (turn !== turns.screen || drafts.get(path) !== sent) {
      return undefined;
    }
    if ("why" in answer) {
      const isLost = isDeleted(draft);
      drafts.set(path, {
        ...withRefusals(draft, answer.why, answer.mistakes),
        sent: answer.sent,
      });
      if (isLost) {
        drafts.delete(path);
      }
      // The editor says it too, if it is there.
      if (isLost || screen.name !== "loggedIn" || !screen.rules) {
        tell(answer.why);
      }
      redraw();
      return undefined;
    }
    drafts.delete(path);
    await doToRule({ says: `Saved the rule “${answer.name}”`, undo: answer.undo }, () =>
      Promise.resolve(undefined),
    );
    return rulesPath({ at: { account: draft.account, rule: answer.id } });
  }

  /** Has core save what the user wrote. It gives the rule's ID, and what takes it back. */
  async function sendDraft(
    draft: Draft,
  ): Promise<Refused | { id: string; name: string; undo: () => Promise<void> }> {
    const { account, was, when, place = { above: [], below: [] } } = draft;
    if (was) {
      const wanted = changesOf(draft);
      const no = await rules.edit(account, was, wanted);
      const { name = was.name } = wanted;
      return no ?? { id: was.id, name, undo: () => unsave(account, was, wanted) };
    }
    const answer = await rules.make(account, { ...contentOf(draft), when }, place, draft.sent);
    if ("why" in answer) {
      return answer;
    }
    const { made } = answer;
    const takeOut = () =>
      doToRule({ says: `Took out the rule “${made.name}” again` }, () =>
        rules.unmake(account, made),
      );
    return { id: made.id, name: made.name, undo: takeOut };
  }

  /** Gives a rule back only what the user had changed in it. */
  const unsave = (account: string, was: Rule, { name, description, steps }: RuleEdit) =>
    doToRule({ says: `Changed the rule “${was.name}” back` }, async () => {
      const before: RuleEdit = {
        ...(name !== undefined && { name: was.name }),
        ...(description !== undefined && { description: was.description ?? "" }),
        ...(steps && { steps: was.steps }),
      };
      return (await rules.edit(account, was, before))?.why;
    });

  const keepSteps = (account: string, rule: Rule, now: DefaultRule) =>
    doToRule({ says: `Kept your steps of “${rule.name}”` }, () =>
      rules.keepMine(account, rule, now),
    );

  async function block(
    account: string,
    targets: ContactDraft[],
    blocked: string,
    isMoved: boolean,
  ): Promise<BlockedNow> {
    const turn = turns.screen;
    const shown = isMoved ? opened() : undefined;
    const before = shown && asOpened(shown);
    dismiss();
    const done: Labelled[] = [];
    let problem: string | undefined;
    for (const target of targets) {
      const { id, labels: _none, ...rest } = target;
      // One after the other, as the sender's own contact comes first, and without it nothing else is any use.
      const answer =
        id === undefined
          ? await addLabelled(account, { ...rest, labels: [blocked] })
          : { id, why: await putLabel(account, id, blocked, true) };
      if (answer.why !== undefined) {
        if (done.length === 0) {
          return { why: answer.why };
        }
        problem = `${capital(nameIn(target))} wasn’t blocked. ${answer.why}`;
        break;
      }
      done.push({ id: answer.id, name: nameIn(target), isNew: id === undefined });
    }
    const beside: Beside = {
      says: `Blocked ${namesOf(done)}`,
      sent: Promise.resolve({
        says: `Blocked ${namesOf(done)}`,
        ...(problem !== undefined && { problem }),
      }),
      takeBack: () => unlabel(account, done, blocked),
    };
    return {
      say: async () => {
        if (turn !== turns.screen) {
          return;
        }
        if (!shown || !before) {
          await sayOf(() => beside);
          return;
        }
        const at = { account, thread: shown.thread };
        const now = opened();
        const moving = moveTo(at, before, { place: "spam" }, undefined, beside);
        if (now?.thread === at.thread && now.account === account) {
          goBack();
        }
        await moving;
      },
    };
  }

  /** Takes back that contacts were blocked. What was added for it goes again. */
  function unlabel(account: string, all: Labelled[], blocked: string): Beside {
    const send = async () => {
      const whys = await Promise.all(
        all.map(async ({ id, isNew }) =>
          isNew
            ? whyNot(await contacts.remove(account, id)).why
            : await putLabel(account, id, blocked, false),
        ),
      );
      const isOver = (_one: Labelled, nth: number) => whys[nth] === undefined;
      const over = all.filter(isOver);
      const still = all.filter((one) => !over.includes(one));
      const why = whys.find((one) => one !== undefined);
      return {
        ...(over.length > 0 && { says: `Unblocked ${namesOf(over)}` }),
        ...(why !== undefined && {
          problem: `${capital(namesOf(still))} ${still.length > 1 ? "are" : "is"} still blocked. ${why}`,
        }),
      };
    };
    return { says: `Unblocked ${namesOf(all)}`, sent: send() };
  }

  async function unblock(
    account: string,
    contact: Contact,
    blocked: OwnLabel,
    sender: Person,
  ): Promise<void> {
    const name = nameIn(contact);
    const match = matchIn(contact, sender.value) ?? "";
    // If it is for a whole domain, that is more than the sender.
    const also = match.startsWith("@") && inWords(match) !== name ? `, with ${inWords(match)}` : "";
    const turn = (isOn: boolean, says: string, notDone: string): Beside => ({
      says,
      sent: putLabel(account, contact.id, blocked.id, isOn).then((why) =>
        why === undefined ? { says } : { problem: `${notDone} ${why}` },
      ),
    });
    await sayOf(() => ({
      ...turn(
        false,
        `Took “${blocked.name}” off ${name}${also}. They’re still in your contacts.`,
        `${capital(name)} still has “${blocked.name}”.`,
      ),
      takeBack: () =>
        turn(
          true,
          `Put “${blocked.name}” back on ${name}`,
          `“${blocked.name}” wasn’t put back on ${name}.`,
        ),
    }));
  }

  const contactNow = (account: string, isIt: (one: Contact) => boolean) => {
    const seen = contacts.of(account);
    return seen.state === "shown" ? seen.contacts.find(isIt) : undefined;
  };

  /** Puts a label on a contact, or takes it off, and gives why not. Without an answer, what core has then counts. */
  async function putLabel(
    account: string,
    id: string,
    wanted: string,
    isOn: boolean,
  ): Promise<string | undefined> {
    const now = () => contactNow(account, (one) => one.id === id)?.labels ?? [];
    const rest = now().filter((one) => one !== wanted);
    const { why } = whyNot(
      await contacts.change(account, id, { labels: isOn ? [...rest, wanted] : rest }),
    );
    return now().includes(wanted) === isOn ? undefined : why;
  }

  /** Adds a contact with a label, and gives its ID or why not. */
  async function addLabelled(
    account: string,
    wanted: NewContact,
  ): Promise<{ id: string; why?: string }> {
    const answer = await contacts.create(account, wanted);
    if ("contact" in answer && answer.contact) {
      return { id: answer.contact.id };
    }
    // Without an answer, it is there all the same if core has just this.
    const made = contactNow(account, (one) => allOf(one) === allOf(wanted));
    return made ? { id: made.id } : { id: "", why: whyNot(answer).why ?? "" };
  }

  /** Says what is happening to contacts, and then what really did. */
  async function sayOf(start: (() => Beside) | undefined): Promise<void> {
    const turn = turns.screen;
    const beside = start?.();
    if (!beside || screen.name !== "loggedIn") {
      return;
    }
    const { says, sent, takeBack } = beside;
    const mine: Done = {
      says,
      nth: changes.tick(),
      ...(takeBack && { undo: () => sayOf(takeBack) }),
    };
    put({ ...screen, done: mine, problem: undefined });
    const now = await sent;
    if (turn === turns.screen && screen.name === "loggedIn") {
      const rest = now.says === undefined ? undefined : { ...mine, says: now.says };
      put({
        ...screen,
        done: screen.done === mine && now.says !== says ? rest : screen.done,
        problem: now.problem === undefined ? screen.problem : { says: now.problem },
      });
    }
  }

  async function saveContact(
    account: string,
    was: ContactDraft,
    now: NewContact,
  ): Promise<SavedContact> {
    const turn = turns.screen;
    const { id } = was;
    const change = changesIn(was, now);
    if (id !== undefined && !change) {
      return { id, say: () => undefined };
    }
    dismiss();
    const answer = await (id !== undefined && change
      ? contacts.change(account, id, change)
      : contacts.create(account, now));
    if ("mistakes" in answer) {
      return answer;
    }
    const contact = { ...now, labels: now.labels ?? [], ...answer.contact };
    const name = titleOf(contact);
    /** What it had. Core takes a deleted label only if the contact has it still. */
    const before = () => ({
      ...(change?.name !== undefined && { name: was.name ?? "" }),
      ...(change?.addresses && { addresses: was.addresses }),
      ...(change?.labels && { labels: labelsThere(account, was.labels, contact.labels) }),
    });
    const line =
      id === undefined
        ? {
            says: `Added “${name}” to your contacts`,
            undo: () =>
              doToContact(
                `Took “${name}” out of your contacts again`,
                `“${name}” is still in your contacts.`,
                () => contacts.remove(account, contact.id ?? ""),
              ),
          }
        : {
            says: `Saved “${name}”`,
            undo: () =>
              doToContact(`Changed “${titleOf(was)}” back`, `“${name}” wasn’t changed back.`, () =>
                contacts.change(account, id, before()),
              ),
          };
    return {
      id: contact.id,
      say: () => {
        if (turn === turns.screen) {
          void sayAndDo(line, async () => ({}));
        }
      },
    };
  }

  /** Those of these labels that core lets a contact have, which has `had` already. */
  function labelsThere(account: string, ids: string[], had: string[] = []): string[] {
    const there = new Set([...labelsOf(account).map(({ id }) => id), ...had]);
    return ids.filter((id) => there.has(id));
  }

  /** Does something to a contact and says so, or what didn't happen and why. */
  const doToContact = async (says: string, notDone: string, send: () => Promise<Answer>) => {
    await sayAndDo(
      { says },
      async () => whyNot(await send()),
      (why) => `${notDone} ${why}`,
    );
  };

  async function deleteContact(account: string, contact: Contact): Promise<void> {
    let isUndone = false;
    const deleting = contacts.remove(account, contact.id);
    const line = {
      says: saysContactDeleted(contact),
      undo: () => {
        isUndone = true;
        return restoreContact(account, contact, deleting);
      },
    };
    await sayAndDo(
      line,
      // If it is to come back anyway, nobody has to know that it never went.
      async () => {
        const why = whyNot(await deleting);
        return isUndone ? {} : why;
      },
      (why) => `“${titleOf(contact)}” wasn’t deleted. ${why}`,
    );
  }

  /** Adds a contact again, and core gives it another ID. `deleting` has it as it was, as another device can have changed it. */
  async function restoreContact(
    account: string,
    contact: Contact,
    deleting: Promise<Answer>,
  ): Promise<void> {
    const turn = turns.screen;
    const name = titleOf(contact);
    let isBack = false;
    await doToContact(`Brought back “${name}”`, `“${name}” wasn’t brought back.`, async () => {
      const gone = await deleting;
      const was = ("contact" in gone && gone.contact) || contact;
      const answer = await contacts.putBack(account, {
        ...was,
        labels: labelsThere(account, was.labels),
      });
      isBack = "contact" in answer;
      return answer;
    });
    if (!isBack && turn === turns.screen && screen.name === "loggedIn" && !screen.done) {
      // Nothing else has it any more, so the user can try again, unless they have done something else since.
      const tryAgain = () => restoreContact(account, contact, deleting);
      const says = saysContactDeleted(contact);
      put({ ...screen, done: { says, nth: changes.tick(), undo: tryAgain } });
    }
  }

  async function doToRule(
    line: Omit<Done, "nth">,
    send: () => Promise<string | undefined>,
  ): Promise<void> {
    await sayAndDo(line, async () => {
      const why = await send();
      return why === undefined ? {} : { why };
    });
  }

  /** Core can make a label that a starting rule names, as it adds the rule. */
  async function getLabelsOf(account: string, { steps }: Pick<Rule, "steps">): Promise<void> {
    const known = new Set(labelsOf(account).map(({ id }) => id));
    const named = [...JSON.stringify(steps).matchAll(/"(lb_\w+)"/g)];
    if (named.some(([, id = ""]) => !known.has(id))) {
      await refresh(true);
    }
  }

  async function undo(): Promise<void> {
    const done = screen.name === "loggedIn" ? screen.done : undefined;
    if (!done?.undo) {
      return;
    }
    if (done.before) {
      batches.back(done.before);
    }
    isUndoing = true;
    const undoing = done.undo();
    isUndoing = false;
    redraw();
    await undoing;
  }

  function forget(): void {
    if (screen.name === "loggedIn") {
      put({ ...screen, done: undefined });
    }
  }

  function tell(says: string): void {
    if (screen.name === "loggedIn") {
      put({ ...screen, problem: { says } });
    }
  }

  function dismiss(): void {
    if (screen.name === "loggedIn") {
      put({ ...screen, problem: undefined });
    }
  }

  function redraw(): void {
    if (screen.name === "loggedIn") {
      put(screen);
    }
  }

  /**
   * Marks the thread that opened seen. A suspect message that is unseen stays so until the user asks for it, and then the
   * others are marked by themselves. In a tab that nobody can see, that waits until somebody does.
   */
  function markOpened(): void {
    const shown = opened();
    if (!shown || marked !== "no" || !visible()) {
      return;
    }
    const { messages } = shown.inSight;
    if (wasMarked !== undefined) {
      marked = wasMarked;
      markSeen(messages);
      return;
    }
    const unseen = unseenIn(shown, messages);
    // If none came in, those that did are older than what core gave, so they haven't been in sight.
    if (
      unseen.some(({ suspect }) => suspect) ||
      !messages.some(({ direction }) => direction === "in")
    ) {
      marked = "some";
      markSeen(messages);
      return;
    }
    marked = "all";
    if (unseen.length > 0 || !asOpened(shown).seen) {
      void changeOpen(shown, { seen: true });
    }
  }

  /** Marks seen what has been in sight of the open thread, and nothing else, as the user may have marked that unseen. */
  function markSeen(messages: Message[]): void {
    const shown = opened();
    if (shown) {
      const those = unseenIn(shown, messages).filter(
        ({ id, suspect }) => !suspect && !left.has(id),
      );
      void markMessages(shown, those, true);
    }
  }

  async function markMessages(
    shown: ShownThread,
    those: Message[],
    seen: boolean,
  ): Promise<string | undefined> {
    if (those.length === 0) {
      return undefined;
    }
    // Only core knows whether there are more on older pages.
    const isMaybeMore = shown.read.next !== undefined && !asOpened(shown).seen;
    const unseen = !seen || isMaybeMore || unseenIn(shown).some((one) => !those.includes(one));
    return changeOpen(shown, { seen, only: { messages: those.map(({ id }) => id), unseen } });
  }

  async function mark(message: Message, seen: boolean): Promise<void> {
    const shown = opened();
    if (!shown) {
      return;
    }
    const turn = turns.screen;
    left.add(message.id);
    dismiss();
    const why = await markMessages(shown, [message], seen);
    if (why !== undefined && turn === turns.screen && screen.name === "loggedIn") {
      const says = `Couldn’t mark a message as ${seen ? "seen" : "unseen"}`;
      put({ ...screen, problem: { says, subject: shown.read.thread.subject } });
    }
  }

  async function changeOpen(shown: ShownThread, what: What): Promise<string | undefined> {
    const { account, thread } = shown;
    const change = { at: { account, thread }, what, shown: asOpened(shown) };
    const [why] = await changeThreads(account, [change]);
    return why;
  }

  function trust(message: Message): void {
    const shown = opened();
    if (shown) {
      void markMessages(shown, unseenIn(shown, [message]), true);
    }
  }

  async function markUnseen(): Promise<void> {
    const shown = opened();
    if (!shown) {
      return;
    }
    const turn = turns.screen;
    const done = changeOpen(shown, { seen: false });
    goBack();
    if ((await done) !== undefined && turn === turns.screen && screen.name === "loggedIn") {
      put({ ...screen, problem: { says: "Couldn’t mark that conversation as unseen." } });
    }
  }

  function go(path: string): void {
    const isNew = path !== browser.location.pathname;
    if (screen.name === "loggedIn") {
      if (isNew) {
        browser.history.pushState(entryFor(path, screen), "", path);
      }
      put({ ...screen, problem: undefined });
    }
    void arrive();
  }

  /** What the browser's history is to remember of a page that the user goes to. entry.ts says what that can be. */
  function entryFor(path: string, { list, thread, search: shown, sought }: LoggedIn): unknown {
    if (path === SEARCH.path) {
      return sought ? entries.entry(sought) : null;
    }
    if (thread) {
      return rulesAt(path)?.at ? threadPath(thread) : null;
    }
    const at = threadAt(path);
    const found = shown?.found[at?.account ?? ""];
    const result = found && resultsIn(found).find((one) => one.thread.id === at?.thread);
    return at ? threadEntry(list, result?.messages[0]) : null;
  }

  function goBack(): void {
    const state: unknown = browser.history.state;
    // To go on to the thread would leave its page with another way back than its list.
    if (threadFrom(state).list || threadAt(String(state))) {
      browser.history.back();
    } else {
      browser.history.pushState(null, "", SWEEP.path);
      void arrive();
    }
  }

  async function body(account: string, message: Message): Promise<Body> {
    if (!jmail) {
      throw new LoginEnded();
    }
    const turn = turns.screen;
    try {
      return await jmail.core.body(account, message);
    } catch (error) {
      endIfRefused(error, turn);
      throw error;
    }
  }

  async function links(...wanted: Parameters<Core["links"]>): ReturnType<Core["links"]> {
    if (!jmail) {
      throw new LoginEnded();
    }
    const turn = turns.screen;
    try {
      return await jmail.core.links(...wanted);
    } catch (error) {
      endIfRefused(error, turn);
      throw error;
    }
  }

  async function logIn(): Promise<void> {
    const show = begin();
    try {
      await jmail?.login.start();
    } catch {
      show({ name: "loggedOut", message: LOGIN_FAILED });
    }
  }

  async function logOut(): Promise<void> {
    const show = begin();
    entries.forget();
    // First, as this may leave for another page, and Back would return here.
    browser.history.replaceState(null, "", "/");
    show({ name: "loading" });
    try {
      const result = await jmail?.login.logOut();
      show(
        result === "unreached"
          ? {
              name: "loggedOut",
              message:
                "You are logged out on this device. The login service couldn't be reached to end the login there too.",
            }
          : { name: "loggedOut" },
      );
    } catch {
      show({ name: "unreachable", canLogOut: true });
    }
  }

  browser.events.addEventListener("visibilitychange", () => {
    markOpened();
    if (visible()) {
      waitForUpdates();
      look();
    }
  });
  // Coming back from another window beside this one, which hid nothing.
  browser.events.addEventListener("focus", look);
  // The network is back. A connection from before it went may be dead without a word.
  browser.events.addEventListener("online", () => jmail?.live.restart());
  browser.events.addEventListener("popstate", () => {
    if (screen.name === "loggedOut") {
      // What is behind this page was the user's who logged out.
      browser.history.replaceState(null, "", "/");
    }
    void arrive();
  });

  return {
    screen: () => screen,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open,
    refresh: refreshNow,
    search,
    searchAgain,
    searchBack,
    older,
    olderMessages,
    go,
    goBack,
    again,
    body,
    links,
    cameInSight,
    trust,
    mark,
    markUnseen,
    move: (at, thread, place) => move(at, thread, place),
    moveOpen,
    putOffOpen,
    flag,
    label,
    moveAll,
    putOffAll,
    flagAll,
    markAll,
    labelAll,
    showNew,
    leave,
    addLabel,
    renameLabel,
    deleteLabel,
    countLabels,
    turnRule: (...wanted) => changeRule(rules.turn(...wanted)),
    moveRule: (...wanted) => changeRule(rules.move(...wanted)),
    deleteRule,
    addRule,
    takeSteps,
    keepSteps,
    editRule,
    newRule,
    getRulesOf,
    changeDraft,
    saveDraft,
    dropDraft,
    saveContact,
    block,
    unblock,
    deleteContact,
    tell,
    turnKeys: (isOn) => {
      keys.turn(isOn);
      redraw();
    },
    undo,
    forget,
    dismiss,
    logIn,
    logOut,
  };
}

/** Says what was done to some threads. `isOne` is whether it was never more than one, and not only one that core did. */
type Line = (done: Change[], isOne: boolean) => Told;

/** Says how many there were, or for one, its subject. */
const named =
  (says: (done: Change[], number: string) => string): Line =>
  (done, isOne) => ({
    says: says(done, isOne ? "" : ` ${done.length}`),
    ...(isOne && done[0] && { subject: done[0].shown.subject }),
  });

const saysContactDeleted = (contact: Contact) => `Deleted “${titleOf(contact)}” from your contacts`;

/** Why core didn't do something to a contact, if so. */
/** All that core would give a contact, to see whether it is there. */
const allOf = ({ name, addresses, labels }: NewContact) =>
  JSON.stringify([name, addresses.map(({ value }) => value), labels]);

/** A contact that was given a label. */
interface Labelled {
  id: string;
  name: string;
  isNew: boolean;
}
const namesOf = (all: Labelled[]) => all.map(({ name }) => name).join(" and ");
const capital = (text: string) => text.replace(/^./u, (first) => first.toUpperCase());

const whyNot = (answer: Answer): { why?: string } =>
  "mistakes" in answer ? { why: Object.values(answer.mistakes).join(" ") } : {};

const everyRule = (lists: AccountRules["lists"]) => lists.flatMap(({ rules }) => rules);

const saysDeleted = ({ name }: Rule) => `Deleted the rule “${name}”`;

/** Whether a change says nothing. */
const isEmpty = ({ putOn = [], takeOff = [], place, seen, timer, clearTimer }: What) =>
  putOn.length + takeOff.length === 0 &&
  place === undefined &&
  seen === undefined &&
  timer === undefined &&
  !clearTimer;

/** Why a call to core about threads failed, in a word. */
function troubleOf(error: unknown): string {
  if (error instanceof Wrong) {
    return "wrong";
  }
  return error instanceof Unsure && !(error instanceof Busy) ? "unsure" : "failed";
}

/** For lists that have just come. */
function fresh(): Pick<LoggedIn, "now" | "refreshing" | "failed"> {
  return { now: new Date(), refreshing: false, failed: undefined };
}

/** Says where a thread went that was to go to `asked`. Core's rules decide that, and if it is elsewhere, `why` goes on. */
function whereTo(
  before: Thread,
  asked: string,
  now: Thread,
  back: boolean,
  zone: Zone | undefined,
): { says: string; why: string } {
  if (now.place === asked && asked === DAY.id && now.timer && zone) {
    const until = longDay(dayOf(now.timer.at, zone), new Date(), zone);
    return { says: `Put off until ${until}${back ? " again" : ""}`, why: "" };
  }
  const name = placeName(now.place) ?? "another place";
  if (now.place === asked) {
    return { says: `Moved ${back ? "back " : ""}to ${name}`, why: "" };
  }
  return {
    says: `${now.place === before.place ? "Still in" : "Moved to"} ${name}`,
    why: `, ${whyThere(before, now)}`,
  };
}

/** Why core put a thread somewhere else. */
const whyThere = (before: Thread, now: Thread) =>
  Date.parse(now.lastAt) > Date.parse(before.lastAt)
    ? "as something new came in"
    : "as your rules say";

/** Why some of several threads didn't change, by what core or the app calls it. */
const STAYED: Record<string, (number: number) => string> = {
  conflict: (number) => `${number} stayed, as new mail came in`,
  notFound: (number) => `${number} ${number === 1 ? "isn’t" : "aren’t"} there any more`,
  tooManyLabels: (number) =>
    `${number} stayed, as a thread can have up to ${MOST_ON_THREAD} labels`,
  wrong: (number) => `${number} stayed, as one of those labels isn’t there any more`,
  // Core saves many in several steps, so nobody knows until the list comes again.
  unsure: (number) => `${number} may not have changed, as jmail can’t be reached`,
  failed: (number) => `${number} may not have changed, as something went wrong`,
};

/** How many threads core didn't do it to, for each reason. */
function saysStayed(answers: { change: Change; why: string | undefined }[]): string[] {
  const numbers = new Map<string, number>();
  const says = new Map<string, (number: number) => string>();
  for (const { change, why } of answers) {
    const { shown, what, result } = change;
    const now = result?.thread;
    let key = why ?? "failed";
    let say = STAYED[key] ?? STAYED["failed"];
    if (why === undefined && now && what.place !== undefined) {
      const reason = whyThere(shown, now);
      const to =
        now.place === shown.place ? "stayed" : `went to ${placeName(now.place) ?? "another place"}`;
      key = `${to}, ${reason}`;
      say = (number) => `${number} ${key}`;
    } else if (why === undefined && what.seen === false) {
      key = "only sent";
      say = (number) => `${number} stayed seen, as nobody has written back`;
    }
    numbers.set(key, (numbers.get(key) ?? 0) + 1);
    if (say) {
      says.set(key, say);
    }
  }
  return [...numbers].map(([key, number]) => says.get(key)?.(number) ?? "");
}

/**
 * A thread that shows, with what came since at the end, whatever its time. So nothing that somebody reads moves. The
 * messages that show stay as they are, also if core left some off.
 */
function withNew(shown: ReadThread, { thread, messages }: ReadThread): ReadThread {
  return { ...shown, thread, messages: [...notIn(shown, messages), ...shown.messages] };
}

/** A thread with the older messages of its next page after those that it has, as the newest is first. */
function withOlder({ thread, ...had }: ReadThread, page: ReadThread): ReadThread {
  const { messages, more, next } = page;
  return {
    thread,
    messages: [...had.messages, ...notIn(had, messages)],
    more,
    ...(next !== undefined && { next }),
  };
}

function notIn(had: Pick<ReadThread, "messages">, messages: Message[]): Message[] {
  const ids = new Set(had.messages.map(({ id }) => id));
  return messages.filter(({ id }) => !ids.has(id));
}

/** A thread with as many older messages as it takes to have this one, or all that there are. */
async function downTo(
  core: Core,
  at: ThreadAddress,
  given: ReadThread,
  message: string,
): Promise<ReadThread> {
  let read = given;
  try {
    while (read.next !== undefined && !hasMessage(read, message)) {
      read = withOlder(read, await core.thread(at.account, at.thread, read.next));
    }
  } catch (error) {
    if (refused(error)) {
      throw error;
    }
    // Then it opens as any other does.
  }
  return read;
}

const hasMessage = ({ messages }: ReadThread, message: string) =>
  messages.some(({ id }) => id === message);

/** Whether a thread shows, and none of these messages do. */
const isApart = (shown: ReadThread | undefined, { messages }: ReadThread) =>
  shown !== undefined &&
  shown.messages.length > 0 &&
  notIn(shown, messages).length === messages.length;

/** The pages of a list as one. A thread that got a message in between can be on two, and the later one counts. */
function joined(pages: ThreadPage[], asked: number): Page {
  const threads = new Map(pages.flatMap((page) => page.threads).map((one) => [one.id, one]));
  return { threads: [...threads.values()], more: pages.at(-1)?.next !== undefined, asked };
}

/** How many threads there are on some pages. */
const size = (pages: ThreadPage[]) => joined(pages, 0).threads.length;

/** Sweep, as it comes with the accounts. */
function firstPages({ given, asked }: Pick<LoggedIn, "given" | "asked">): Held {
  return { asked, pages: Object.fromEntries(given.map(({ id, inbox }) => [id, [inbox]])) };
}

/** What core says of whether each message is seen, unless it was asked before what is there already. */
function withMarks(
  had: ReadonlyMap<string, Mark> = new Map(),
  { thread: { arrived }, messages }: ReadThread,
  asked: number,
): ReadonlyMap<string, Mark> {
  const marks = new Map(had);
  for (const { id, seen } of messages) {
    const before = had.get(id);
    if (!before || before.asked < asked) {
      const first = Math.min(arrived, before?.arrived ?? arrived);
      marks.set(id, { id, seen, asked, arrived: first });
    }
  }
  return marks;
}

/** The screen for a login that can't go on, or nothing if trying again may work. */
function refused(error: unknown): Screen | undefined {
  if (error instanceof LoginEnded) {
    return { name: "loggedOut", message: "Your login has ended. Log in again." };
  }
  return error instanceof NoAccount ? { name: "noAccount" } : undefined;
}
