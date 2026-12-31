import { type ThreadAddress, threadAt } from "./address";
import { type Change, openChanges, type Page, toSend, type What } from "./changes";
import {
  type Account,
  type Body,
  type Core,
  type Message,
  NoAccount,
  NotThere,
  openCore,
  type Place,
  type ReadThread,
  type Thread,
  type ThreadPage,
  Unsure,
} from "./core";
import { type Count, type List, listAt, placeName, SWEEP, WAITING } from "./lists";
import { type Live, openLive } from "./live";
import { type Browser, type Login, LoginEnded, openLogin } from "./login";
import { createPace } from "./pace";
import { loadSettings } from "./settings";

/** An account as the user sees it, with the changes that core hasn't answered yet. */
export interface Listed {
  id: string;
  name: string;
  /** How many threads its lists have. */
  counts: Count[];
  /** Its threads in the list that shows, or nothing if core hasn't given them yet. */
  page: Pick<ThreadPage, "threads" | "more"> | undefined;
  older: Older;
}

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
  /** The last move, for as long as it can be undone. */
  moved: Moved | undefined;
  /** The thread that shows in place of the list. */
  thread: OpenThread | undefined;
  /** The place that the open thread is in. */
  here: string | undefined;
}

/** Something to tell the user, perhaps about a thread. */
export interface Told {
  says: string;
  subject?: string;
}

export interface Moved extends Told {
  /** Each line has another. */
  nth: number;
  change: Change;
  subject: string;
  canUndo: boolean;
}

export type OpenThread = ThreadAddress &
  (
    | { state: "loading" | "failed" | "gone" }
    /**
     * `now` is when it came, as the times of its messages depend on it, and `asked` when it was asked for. `seen` is
     * `read` as it was when the user last saw its newest message. What came in since may be further down.
     */
    | {
        state: "shown";
        read: ReadThread;
        seen: ReadThread;
        now: Date;
        asked: number;
        older?: Older;
      }
  );
type ShownThread = Extract<OpenThread, { state: "shown" }>;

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
  /** Gets older threads of an account, for the list that shows. */
  older: (account: string) => Promise<void>;
  /** Gets older messages of the open thread. */
  olderMessages: () => Promise<void>;
  /** Goes to a page of the app. */
  go: (path: string) => void;
  /** Leaves the open thread: back to the list that it was opened from, or to Sweep. */
  goToList: () => void;
  /** Gets the thread that is open again. */
  again: () => Promise<void>;
  /** Gets what a message of an account says. */
  body: (account: string, message: Message) => Promise<Body>;
  /** Gets links to files of a message of an account, or nothing for a file that is gone. */
  links: Core["links"];
  /** A message that came while its thread was open is in sight, and so is all that is above it. */
  saw: (message: Message) => void;
  /** The user chose to see a suspect message of the open thread. */
  trust: (message: Message) => void;
  /** Marks the open thread unread, and leaves it. */
  markUnread: () => Promise<void>;
  /** Moves a thread of the list that shows. */
  move: (at: ThreadAddress, thread: Thread, place: string) => Promise<void>;
  /** Moves the open thread, and leaves it. */
  moveOpen: (place: string) => Promise<void>;
  /** Moves the thread of the last move back to where it was. */
  undo: () => Promise<void>;
  /** The time to undo the last move is over. */
  forget: () => void;
  /** The user has seen what didn't happen. */
  dismiss: () => void;
  logIn: () => Promise<void>;
  logOut: () => Promise<void>;
}

/** How long the page may hear nothing of changes before it says so. Most breaks are over sooner. */
const PATIENCE = 60_000;
const LOGIN_FAILED = "Logging in didn't work. Try again.";

/** Why a move didn't happen, by what core or the app calls it. */
const NOT_MOVED: Record<string, string> = {
  conflict: "Something new came in, so this wasn’t moved",
  notFound: "This isn’t there any more, so it wasn’t moved",
  unsure: "Couldn’t reach jmail to move this",
};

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
  const turns = { screen: 0, again: 0, address: 0, list: 0 };
  const changes = openChanges();
  /** The open thread, until it is marked read. It is held back while its newest message hides behind a warning. */
  let unmarked: { thread: ShownThread; held: boolean } | undefined;

  function put(next: Screen): void {
    screen = next.name === "loggedIn" ? asSeen(next) : next;
    if (next.name === "loggedOut") {
      changes.clear();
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
  function asSeen(next: LoggedIn): LoggedIn {
    const { given, asked, counted, lists, list, thread } = next;
    return {
      ...next,
      accounts: given.map(({ id, name, counts, inbox }) => {
        // An account that is new has no earlier counts.
        const base = counted.given.find((one) => one.id === id);
        const came = base ? { ...base.inbox, asked: counted.asked } : { ...inbox, asked };
        const held = lists[list.id];
        const pages = held?.pages[id];
        return {
          id,
          name,
          counts: changes.counts(id, base ? base.counts : counts, came),
          page: pages && changes.list(id, list.id, joined(pages, held.asked)),
          older: next.older[id],
        };
      }),
      here: thread?.state === "shown" ? asOpened(thread).place : undefined,
    };
  }

  /** The open thread as it is now, but with only the messages that the user has seen. */
  function asOpened(shown: ShownThread): Thread {
    const now = changes.thread(shown, shown.read.thread, shown.asked);
    const { lastAt, arrived } = shown.seen.thread;
    return { ...now, lastAt, arrived };
  }

  function opened(): ShownThread | undefined {
    const thread = screen.name === "loggedIn" ? screen.thread : undefined;
    return thread?.state === "shown" ? thread : undefined;
  }

  /** Gets the accounts, each with the first page of its Sweep, and the places. */
  async function getStartup(
    core: Core,
  ): Promise<Pick<LoggedIn, "given" | "asked" | "counted" | "places">> {
    const asked = changes.tick();
    const { accounts, places } = await core.startup();
    const came = { given: accounts, asked };
    const had = screen.name === "loggedIn" ? screen.counted : came;
    return { ...came, counted: changes.quietSince(asked) ? came : had, places };
  }

  /**
   * Gets the counts again, once no change is on its way, if the last ones can't be used, or if a thread changed that
   * they came without.
   */
  function settleCounts(): void {
    if (screen.name !== "loggedIn" || !changes.quietSince(changes.tick())) {
      return;
    }
    const { counted, asked } = screen;
    if (
      counted.asked < asked ||
      counted.given.some(({ id, inbox }) => changes.guessed(id, { ...inbox, asked: counted.asked }))
    ) {
      pace.changed();
    }
  }

  /** The pages that there are of an account's list. */
  const pagesOf = (list: List, account: string): ThreadPage[] =>
    (screen.name === "loggedIn" && screen.lists[list.id]?.pages[account]) || [];

  /** How many calls it takes to get the list that shows again. */
  function mostPages(): number {
    if (screen.name !== "loggedIn") {
      return 1;
    }
    const { given, list } = screen;
    return Math.max(1, ...given.map(({ id }) => pagesOf(list, id).length));
  }

  /**
   * Gets a list for each account, and keeps it, unless a newer one is there. It has as many threads as there were, so
   * nothing that somebody scrolled to goes. Each page starts where the one before it ended, so none is missed between
   * two. `first` has the first pages, if they are there already.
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
    const ids = (first?.given ?? screen.given).map(({ id }) => id);
    const isShort = (id: string) => {
      const got = pages[id];
      return !got || (got.at(-1)?.next !== undefined && size(got) < size(pagesOf(list, id)));
    };
    // Somebody can get more of what there is meanwhile.
    for (let short = ids.filter(isShort); short.length > 0; short = ids.filter(isShort)) {
      await Promise.all(
        short.map(async (id) => {
          const got = pages[id] ?? [];
          pages[id] = [...got, await core.list(id, list.id, got.at(-1)?.next)];
        }),
      );
      if (turn !== turns.screen) {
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
        const got = await core.list(account, list.id, next);
        const mail = now();
        const held = mail?.lists[list.id];
        if (!held) {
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
          accounts: [],
          updating: true,
          problem: undefined,
          moved: undefined,
          thread: undefined,
          here: undefined,
        };
        if (show(mail)) {
          await arrive();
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

  /** For the button. */
  async function refreshNow(): Promise<void> {
    if (screen.name === "loggedIn" && !screen.refreshing) {
      await pace.now(() => refresh());
    }
  }

  /**
   * Gets the list that shows again. This is the only way to do so, whatever the reason, and `pace` says when. The page
   * says that it is refreshing, unless nobody asked for it.
   */
  async function refresh(quietly = false): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail) {
      return;
    }
    const { core } = jmail;
    const { list, thread } = screen;
    const { show, fail } = beginPart("again");
    if (!quietly) {
      show({ ...fresh(), refreshing: true, problem: undefined });
    }
    try {
      await Promise.all([
        getStartup(core).then((startup) => {
          const isShown = show(startup);
          settleCounts();
          return isShown ? getList(core, SWEEP, startup) : undefined;
        }),
        // Sweep came with the accounts, or its first page did. Behind an open thread, a list is got when the user comes back to it.
        !thread && list !== SWEEP && getList(core, list),
      ]);
      show(fresh());
    } catch (error) {
      fail(error, { ...fresh(), failed: list.id });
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
  }

  /** Shows the page that the address is for, once somebody is logged in. */
  async function arrive(): Promise<void> {
    if (screen.name !== "loggedIn" || !jmail) {
      return;
    }
    const { core } = jmail;
    const { pathname } = browser.location;
    const at = threadAt(pathname);
    const { show, fail } = beginPart("address");
    unmarked = undefined;
    threadPace.stop();
    const list = listAt(at ? browser.history.state : pathname) ?? SWEEP;
    const waiting = WAITING.lists.includes(list) ? list : screen.waiting;
    if (list !== screen.list) {
      leaveList(screen);
    }
    if (!at) {
      show({ thread: undefined, list, waiting });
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
    show({ thread: { ...at, state: "loading" }, list, waiting, problem: undefined });
    await threadPace.now(() => getThread(core, at));
  }

  /** Leaves only the first page of the list that showed, so that it starts from its newest when it shows again. */
  function leaveList(from: LoggedIn): void {
    turns.list += 1;
    const lists = { ...from.lists };
    const held = lists[from.list.id];
    if (held) {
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

  /** Gets the thread that is open. If it shows already, only what is new changes, and a failure changes nothing. */
  async function getThread(core: Core, at: ThreadAddress): Promise<void> {
    const { show, fail } = beginPart("address");
    const asked = changes.tick();
    try {
      let given = await core.thread(at.account, at.thread);
      // If all of them are new, there may be others between them and those that show.
      while (given.next !== undefined && isApart(opened()?.read, given)) {
        given = withOlder(given, await core.thread(at.account, at.thread, given.next));
      }
      const before = opened();
      const read = before ? withNew(before.read, given) : given;
      const seen = before?.seen ?? read;
      const thread: ShownThread = {
        ...at,
        state: "shown",
        read,
        seen,
        now: new Date(),
        asked,
        older: before?.older,
      };
      if (show({ thread }) && !before) {
        sawNewest(thread);
      }
    } catch (error) {
      const isGone = error instanceof NotThere;
      const stays = opened() && !isGone;
      fail(error, stays ? {} : { thread: { ...at, state: isGone ? "gone" : "failed" } });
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
        const got = await core.thread(account, thread, next);
        const one = now();
        if (!one) {
          return;
        }
        if (one.read.next === next) {
          const read = withOlder(one.read, got);
          // Those on a page may all be there already.
          isMore = read.messages.length === one.read.messages.length;
          show({ read });
        }
      }
      show({ older: undefined });
    } catch (error) {
      endIfRefused(error, turn);
      show({ older: "failed" });
    }
  }

  /** The user can see all of the thread, so it is to be marked read if it is unread. */
  function sawNewest(thread: ShownThread, unread = asOpened(thread).unread): void {
    const message = newestIn(thread.read);
    // Without it, it is older than what core gave, so the user hasn't seen it, nor been warned if it is suspect.
    if (message && unread) {
      unmarked = { thread, held: message.suspect };
      markRead();
    }
  }

  function saw(message: Message): void {
    const shown = opened();
    if (screen.name !== "loggedIn" || !shown || shown.read.messages[0] !== message) {
      return;
    }
    const thread = { ...shown, seen: shown.read };
    put({ ...screen, thread });
    // If nothing else came in, it is unread because the user said so on another device.
    if (newestIn(shown.seen) !== newestIn(shown.read)) {
      // A mark that core hasn't answered yet covers only what the user had seen by then, so what core gave counts too.
      sawNewest(thread, asOpened(thread).unread || thread.read.thread.unread);
    }
  }

  /**
   * Changes a thread, and shows it at once. Then it shows what core answers, or if that is nothing, the thread as it
   * was. Changes to one thread go to core one after the other. It gives why core didn't do it, if so.
   */
  async function changeThread(change: Change, undone?: Change): Promise<string | undefined> {
    if (!jmail) {
      return "failed";
    }
    const { core } = jmail;
    const { at, shown } = change;
    const turn = turns.screen;
    const before = changes.before(at)?.sent;
    const send = async () => {
      // The user knows of no more than core's answer to the move that this undoes. If it didn't happen, there is
      // nothing to undo.
      const known = undone ? (changes.answered(at) ?? shown) : shown;
      change.result = undone?.result?.problem
        ? undone.result
        : await core.modify(at.account, toSend(change, known));
      return change.result;
    };
    change.sent = before ? before.then(send, send) : send();
    changes.begin(change);
    redraw();
    let why: string | undefined;
    try {
      ({ problem: why } = await change.sent);
    } catch (error) {
      why = error instanceof Unsure ? "unsure" : "failed";
      endIfRefused(error, turn);
    }
    if (screen.name !== "loggedOut") {
      changes.end(change);
    }
    redraw();
    settleCounts();
    return why;
  }

  /** Moves a thread, and says so. With `undone`, that is the move that this takes back. */
  async function move(
    at: ThreadAddress,
    shown: Thread,
    place: string,
    undone?: Change,
  ): Promise<void> {
    if (screen.name !== "loggedIn") {
      return;
    }
    const turn = turns.screen;
    const change: Change = { at, what: { place }, shown };
    const { places } = screen;
    const line = (now: Thread): Moved => ({
      nth: changes.tick(),
      change,
      says: whereTo(shown, place, now, undone !== undefined),
      subject: shown.subject,
      canUndo:
        !undone &&
        now.place !== shown.place &&
        places.some(({ id, canMoveTo }) => id === shown.place && canMoveTo),
    });
    const done = changeThread(change, undone);
    put({ ...screen, moved: line({ ...shown, place }), problem: undefined });
    const why = await done;
    if (turn !== turns.screen || screen.name !== "loggedIn") {
      return;
    }
    const isLast = screen.moved?.change === change;
    if (why === undefined) {
      if (isLast && change.result?.thread) {
        put({ ...screen, moved: line(change.result.thread) });
      }
      return;
    }
    put({
      ...screen,
      moved: isLast ? undefined : screen.moved,
      // If the user has changed it again, that counts, and what becomes of it is still to come.
      problem: changes.before(at)
        ? screen.problem
        : { says: NOT_MOVED[why] ?? "Couldn’t move this", subject: shown.subject },
    });
  }

  async function moveOpen(place: string): Promise<void> {
    const shown = opened();
    if (shown) {
      const { account, thread } = shown;
      const done = move({ account, thread }, asOpened(shown), place);
      goToList();
      await done;
    }
  }

  async function undo(): Promise<void> {
    if (screen.name === "loggedIn" && screen.moved?.canUndo) {
      const { change } = screen.moved;
      const now = changes.thread(change.at, change.shown, 0);
      await move(change.at, now, change.shown.place, change);
    }
  }

  function forget(): void {
    if (screen.name === "loggedIn") {
      put({ ...screen, moved: undefined });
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

  /** Marks the open thread read, if it isn't yet. In a tab that nobody can see, that waits until somebody does. */
  function markRead(): void {
    if (unmarked && !unmarked.held && page.visibilityState === "visible") {
      const { thread } = unmarked;
      unmarked = undefined;
      void changeOpen(thread, { read: true });
    }
  }

  function changeOpen(shown: ShownThread, what: What): Promise<string | undefined> {
    const { account, thread } = shown;
    return changeThread({ at: { account, thread }, what, shown: asOpened(shown) });
  }

  function trust(message: Message): void {
    if (unmarked && newestIn(unmarked.thread.read) === message) {
      unmarked.held = false;
      markRead();
    }
  }

  async function markUnread(): Promise<void> {
    const shown = opened();
    if (!shown) {
      return;
    }
    const turn = turns.screen;
    const done = changeOpen(shown, { read: false });
    goToList();
    if ((await done) !== undefined && turn === turns.screen && screen.name === "loggedIn") {
      put({ ...screen, problem: { says: "Couldn’t mark that conversation as unread." } });
    }
  }

  function go(path: string): void {
    const isNew = path !== browser.location.pathname;
    if (screen.name === "loggedIn") {
      const { list, thread } = screen;
      if (isNew) {
        // A thread's page remembers the list before it in the browser's history, as its address.
        browser.history.pushState(!thread && threadAt(path) ? list.path : null, "", path);
      }
      put({ ...screen, problem: undefined });
    }
    void arrive();
  }

  function goToList(): void {
    if (listAt(browser.history.state)) {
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
    markRead();
    if (visible()) {
      waitForUpdates();
      look();
    }
  });
  // Coming back from another window beside this one, which hid nothing.
  browser.events.addEventListener("focus", look);
  // The network is back. A connection from before it went may be dead without a word.
  browser.events.addEventListener("online", () => jmail?.live.restart());
  browser.events.addEventListener("popstate", () => void arrive());

  return {
    screen: () => screen,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open,
    refresh: refreshNow,
    older,
    olderMessages,
    go,
    goToList,
    again: arrive,
    body,
    links,
    saw,
    trust,
    markUnread,
    move: (at, thread, place) => move(at, thread, place),
    moveOpen,
    undo,
    forget,
    dismiss,
    logIn,
    logOut,
  };
}

/** For lists that have just come. */
function fresh(): Pick<LoggedIn, "now" | "refreshing" | "failed"> {
  return { now: new Date(), refreshing: false, failed: undefined };
}

/** Says where a thread went that was to go to `asked`. Core's rules decide that, and it may be elsewhere. */
function whereTo(before: Thread, asked: string, now: Thread, back: boolean): string {
  const name = placeName(now.place) ?? "another place";
  if (now.place === asked) {
    return `Moved ${back ? "back " : ""}to ${name}`;
  }
  const isNewer = Date.parse(now.lastAt) > Date.parse(before.lastAt);
  const why = isNewer ? "as something new came in" : "as your rules say";
  return `${now.place === before.place ? "Still in" : "Moved to"} ${name}, ${why}`;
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

/** The message that says whether a thread is read. */
function newestIn({ messages }: ReadThread): Message | undefined {
  return messages.find(({ direction }) => direction === "in");
}

/** The screen for a login that can't go on, or nothing if trying again may work. */
function refused(error: unknown): Screen | undefined {
  if (error instanceof LoginEnded) {
    return { name: "loggedOut", message: "Your login has ended. Log in again." };
  }
  return error instanceof NoAccount ? { name: "noAccount" } : undefined;
}
