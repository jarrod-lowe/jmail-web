import {
  Fragment,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type ThreadAddress, threadPath } from "./address";
import { ChooseBar, useChoosing, whyNotAll } from "./choose";
import type { Thread } from "./core";
import { shortTime } from "./dates";
import { dayOn, PickDay } from "./day";
import type { Zone } from "./days";
import { accountsFor, isSearchable, isSet, NO_FILTERS, type Wanted, withoutGone } from "./filters";
import { ClearFilters, type Filtering, FoundEnd, FoundStart, SearchBox } from "./find";
import { Fold } from "./fold";
import { foldsWith, foldTogether } from "./folds";
import { Front, type FrontNeeds, looksOf, type Ticked } from "./front";
import { type Group, orderOf } from "./groups";
import { Icon } from "./icons";
import { type PageDeeds, stepTo } from "./keys";
import { CardLabels } from "./label";
import { isFlagged, labelsOn, listName, type OwnLabel } from "./labels";
import {
  ARCHIVE,
  DAY,
  EVERYTHING,
  isLabelList,
  type List,
  placeName,
  SEARCH,
  sumOf,
  tabOf,
  WAITING,
} from "./lists";
import { shownName, visible } from "./names";
import {
  Failed,
  HowMany,
  howMany,
  Link,
  Listing,
  OlderButton,
  Subject,
  Unseen,
  useDismiss,
} from "./parts";
import { PickLabels } from "./pick";
import { nearIn, resultsIn } from "./search";
import type { Chosen, Listed, Session } from "./session";
import { type Side, Smooth } from "./smooth";
import { BatchEnd, BatchStart, SweepDone } from "./sweep";
import { useSwipe } from "./swipe";

/** Where the user left a list. */
interface Spot {
  /** How far down. */
  top: number;
  /** The thread that they did something with, and which it was from the top. */
  path?: string;
  nth?: number;
  /** Whether what had the focus went away, so that this list has to put it somewhere. */
  wanted?: boolean;
  /** Which batch of Sweep showed, for each account. */
  batches?: ReadonlyMap<string, number>;
  /** The cards of several threads that the user has unfolded, by their paths. */
  unfolded?: ReadonlySet<string>;
}

export interface Left {
  get: () => Spot;
  set: (change: Partial<Spot>) => void;
}

/** Keeps where the user left each list, by its ID. */
export function keepLeft(): (list: string) => Left {
  const spots = new Map<string, Spot>();
  return (list) => {
    const get = () => spots.get(list) ?? { top: 0 };
    return { get, set: (change) => void spots.set(list, { ...get(), ...change }) };
  };
}

export function ListPage({
  deeds,
  list,
  side,
  accounts,
  now,
  refreshing,
  failed,
  canMoveTo,
  left,
  menu,
  waiting = WAITING.lists[0],
  sought,
  places = [],
  filtering,
  many,
  batches,
  onSearch,
  onClear,
  onSearchAgain,
  onSearchBack,
  onManage,
  onGo,
  onMove,
  onOlder,
  onAgain,
}: {
  /** What the keyboard shortcuts do here. */
  deeds?: Ref<PageDeeds>;
  list: List;
  /** The side that it comes in from, if it does. */
  side?: Side | undefined;
  accounts: Listed[];
  /** The times are shown as they are from here. */
  now: Date;
  refreshing: boolean;
  /** It couldn't be got again, so this is what there was before that. */
  failed: boolean;
  /** The places that core can move a thread to. */
  canMoveTo: ReadonlySet<string>;
  left: Left;
  /** What is after the parts of Everything. */
  menu?: ReactNode;
  /** The part of Waiting that its tab leads to. */
  waiting?: List;
  /** What was searched for, if the list is what that found. */
  sought?: Wanted | undefined;
  /** The IDs of all places that there are. */
  places?: string[];
  filtering: Filtering;
  /** What can be done with a batch of Sweep. */
  batches?: Pick<Session, "showNew" | "leave"> | undefined;
  /** What can be done with several threads. */
  many: Pick<Session, "moveAll" | "putOffAll" | "flagAll" | "markAll" | "labelAll" | "tell">;
  onSearch: (wanted: Wanted) => void;
  /** The user is done with the search. */
  onClear: () => void;
  /** The user wants an account searched that gave nothing. */
  onSearchAgain: (account: string) => void;
  /** The user wants an account searched for what is older than all that the search looked at. */
  onSearchBack: (account: string) => void;
  /** The user wants to change the labels themselves, of an account. */
  onManage: (account: string) => void;
  onGo: (path: string) => void;
  onMove: (at: ThreadAddress, thread: Thread, place: string) => void;
  /** The user wants older threads of an account. */
  onOlder: (account: string) => void;
  onAgain: () => void;
}) {
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The path of the thread whose row of places is open. */
  const [moving, setMoving] = useState<string>();
  const close = useCallback(() => setMoving(undefined), []);
  // A label is of one account.
  const having = isLabelList(list)
    ? accounts.filter(({ labels }) => labels.some(({ id }) => id === list.id))
    : sought
      ? accountsFor(sought.filters, accounts)
      : accounts;
  const cards = having.flatMap(cardsOf);
  const all = having.flatMap(chosenOf);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(
    () => left.get().unfolded ?? new Set(),
  );
  const choosing = useChoosing(all);
  const { chosen, end } = choosing;
  const isChoosing = chosen.length > 0;
  const chosenPaths = new Set(chosen.map(({ at }) => threadPath(at)));
  /** The paths of the threads whose labels the user is choosing. */
  const [labelling, setLabelling] = useState<ReadonlySet<string>>();
  const labelled = all.filter(({ at }) => labelling?.has(threadPath(at)));
  if (labelling && labelled.length === 0) {
    setLabelling(undefined);
  }
  /** The threads that the user wants to put off, while they choose the day, and the card that it was asked on. */
  const [puttingOff, setPuttingOff] = useState<{ threads: Chosen[]; path?: string }>();
  const sliding = useSwipe(main, moving, setMoving, isChoosing);

  /** The thread that the user was at, or if it is gone, the one that is in its spot now. */
  const refocus = useCallback(
    (options?: FocusOptions) => {
      const { path, nth } = left.get();
      left.set({ wanted: false });
      const rows = rowsIn(main.current);
      const own = rows.find((row) => row.dataset["path"] === path);
      const next = nth === undefined ? undefined : rows[Math.min(nth, rows.length - 1)];
      (toFocus(own ?? next) ?? heading.current)?.focus(options);
    },
    [left],
  );
  useLayoutEffect(() => {
    refocus({ preventScroll: true });
    window.scrollTo(0, left.get().top);
    const keep = () => {
      left.set({ top: window.scrollY });
    };
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, [left, refocus]);
  const isNew = useRef(true);
  useLayoutEffect(() => {
    const before = left.get().batches;
    const had = having.flatMap(({ id, batch }) => (batch ? [[id, batch] as const] : []));
    left.set({ batches: new Map(had.map(([id, { nth }]) => [id, nth])) });
    const [turned] = had.find(([id, { nth }]) => nth > (before?.get(id) ?? nth)) ?? [];
    const line = [...(main.current?.querySelectorAll<HTMLElement>("[data-batch]") ?? [])].find(
      ({ dataset }) => dataset["batch"] === turned || dataset["batch"] === "",
    );
    if (turned !== undefined && line) {
      // Another batch starts from its top, also if the last thread of the one before it was open.
      const isAlone = having.length === 1;
      const { activeElement } = document;
      if (isAlone) {
        window.scrollTo(0, 0);
      }
      // If it turned by itself, the focus stays on what has it, such as "Refresh".
      if (
        left.get().wanted ||
        isNew.current ||
        activeElement === document.body ||
        activeElement === heading.current
      ) {
        line.focus({ preventScroll: isAlone });
      }
      left.set({ wanted: false });
    } else if (left.get().wanted) {
      refocus();
    } else if (
      // Another batch took what had the focus with it, or one came back as core didn't do what was asked.
      had.some(([id, { nth }]) => nth !== (before?.get(id) ?? nth)) &&
      document.activeElement === document.body
    ) {
      refocus({ preventScroll: true });
    }
    isNew.current = false;
  });
  /** `going` are the threads that may leave the list. */
  const leaveAt = (path: string, wanted: boolean, going: ReadonlySet<string>) => {
    const paths = cards.flatMap((card) => {
      const own = card.threads.map(({ at }) => threadPath(at));
      // With only one thread left, it is that thread's own card.
      const isStaying = card.isFold && own.filter((one) => !going.has(one)).length > 1;
      return [
        ...(isStaying || card.path === path ? [card.path] : []),
        ...(!card.isFold || unfolded.has(card.path) ? own : []),
      ];
    });
    const staying = paths.slice(0, paths.indexOf(path)).filter((one) => !going.has(one));
    left.set({ path, nth: staying.length, wanted });
  };
  // What had the focus may have gone with the bar, or with the threads.
  const wasChoosing = useRef(false);
  useLayoutEffect(() => {
    if (wasChoosing.current && !isChoosing && document.activeElement === document.body) {
      refocus({ preventScroll: true });
    }
    wasChoosing.current = isChoosing;
  }, [isChoosing, refocus]);

  const askDay = (path: string, threads: Chosen[]) => {
    leaveAt(path, false, new Set());
    close();
    setPuttingOff({ threads, path });
  };
  const putOff = (day: string) => {
    if (puttingOff) {
      const { threads, path = left.get().path ?? "" } = puttingOff;
      leaveAt(path, true, new Set(threads.map(({ at }) => threadPath(at))));
      setPuttingOff(undefined);
      end();
      void many.putOffAll(threads, day);
    }
  };

  const tab = tabOf(list);
  const isEverything = tab === EVERYTHING;
  const isSearch = list === SEARCH;
  const row = {
    now,
    moving,
    sliding,
    canMoveTo,
    saysWhere: isEverything,
    chosen: isChoosing ? chosenPaths : undefined,
    isFull: choosing.isFull,
    onChoose: (path: string, threads: string[]) => {
      close();
      left.set({ path });
      choosing.toggle(threads);
    },
    onToggle: (path: string) => setMoving(moving === path ? undefined : path),
    onClose: close,
    onOpen: (path: string) => {
      leaveAt(path, false, new Set([path]));
      onGo(path);
    },
    onMove: (at: ThreadAddress, thread: Thread, place: string) => {
      const path = threadPath(at);
      if (place === DAY.id) {
        askDay(path, [{ at, thread }]);
        return;
      }
      leaveAt(path, true, new Set([path]));
      close();
      onMove(at, thread, place);
    },
    unfolded,
    onUnfold: (path: string) => {
      const next = new Set(unfolded);
      if (!next.delete(path)) {
        next.add(path);
      }
      close();
      left.set({ unfolded: next });
      setUnfolded(next);
    },
    onMoveCard: ({ path, threads }: Card, place: string) => {
      if (place === DAY.id) {
        askDay(path, threads);
        return;
      }
      leaveAt(path, true, new Set(threads.map(({ at }) => threadPath(at))));
      close();
      void many.moveAll(threads, place);
    },
  };
  // With several accounts, nobody would ever get past the first.
  const more = {
    onOlder,
    onSearchAgain,
    onSearchBack,
    isAlone: having.length === 1,
    onArchive: canMoveTo.has(ARCHIVE.id)
      ? (those: Chosen[]) => {
          left.set({ wanted: true });
          void many.moveAll(those, ARCHIVE.id);
        }
      : undefined,
    onLeave: (account: string) => {
      left.set({ wanted: true });
      batches?.leave(account);
    },
    onShowNew: (account: string) => {
      // The button goes, and the newest of them is the first card.
      left.set({ path: "", nth: 0, wanted: having.length === 1 });
      batches?.showNew(account);
    },
  };
  const isSwept = having.every(({ batch }) => batch && batch.size === 0 && !batch.waits);
  const counts = accounts.flatMap((account) => account.counts);
  // Each account says by itself what became of a search in it.
  const isHere = isSearch || having.some(({ page }) => page);
  const name = listName(
    list,
    having.flatMap(({ labels }) => labels),
  );
  const isMore = having.some(({ page }) => page?.more);
  const [first] = chosen;
  const isOfOne = areOfOne(chosen);
  const ofFirst = having.find(({ id }) => id === first?.at.account);
  const ofLabelled = having.find(({ id }) => id === labelled[0]?.at.account);
  const label = (threads: Chosen[]) => {
    if (areOfOne(threads)) {
      setLabelling(new Set(threads.map(({ at }) => threadPath(at))));
    } else {
      many.tell("Each account has labels of its own. Choose threads of only one to label them.");
    }
  };
  const [zone, ...otherZones] = having
    .filter(({ id }) => puttingOff?.threads.some(({ at }) => at.account === id))
    .map((one) => one.zone);
  const moveAll = (place: string) => {
    if (place === DAY.id) {
      setPuttingOff({ threads: chosen });
      return;
    }
    leaveAt(left.get().path ?? "", true, chosenPaths);
    end();
    void many.moveAll(chosen, place);
  };
  /** The card that has the focus, which can be one in another. */
  const cardAt = (): Card | undefined => {
    const path = document.activeElement?.closest<HTMLElement>(".row")?.dataset["path"];
    const own = all.filter(({ at }) => threadPath(at) === path);
    return (
      cards.find((card) => card.path === path) ??
      (path !== undefined && own.length > 0 ? { path, isFold: false, threads: own } : undefined)
    );
  };
  /** Does something that may take the card with the focus off the list. */
  const change = (what: (threads: Chosen[]) => Promise<void>) => {
    const card = isChoosing ? undefined : cardAt();
    if (card) {
      leaveAt(card.path, true, new Set(card.threads.map(({ at }) => threadPath(at))));
    }
    if (isChoosing || card) {
      void what(card?.threads ?? chosen);
    }
  };
  useImperativeHandle(deeds, () => ({
    step: (way) =>
      stepTo(
        rowsIn(main.current).map((box) => ({ box, focus: toFocus(box) })),
        way,
        "nearest",
      ),
    move: (place) => {
      const card = isChoosing ? undefined : cardAt();
      const threads = card?.threads ?? chosen;
      const [one] = threads;
      const isThere = place !== DAY.id && threads.every(({ thread }) => thread.place === place);
      if (!one || isThere || !canMoveTo.has(place)) {
        return;
      }
      if (!card) {
        moveAll(place);
      } else if (card.isFold) {
        row.onMoveCard(card, place);
      } else {
        row.onMove(one.at, one.thread, place);
      }
    },
    flag: () => change(many.flagAll),
    mark: () => change(many.markAll),
    label: () => {
      const threads = isChoosing ? chosen : cardAt()?.threads;
      if (threads) {
        label(threads);
      }
    },
    choose: () => {
      const card = cardAt();
      if (card) {
        row.onChoose(
          card.path,
          card.threads.map(({ at }) => threadPath(at)),
        );
        // What had the focus is no link while the user chooses.
        left.set({ wanted: true });
      }
    },
    rest: () => {
      const { activeElement } = document;
      const archive = ".rest .btn";
      if (activeElement instanceof HTMLElement && activeElement.matches(archive)) {
        activeElement.click();
        return;
      }
      // With several accounts, it is that of the one that the user is at.
      const button =
        activeElement?.closest("main section")?.querySelector<HTMLElement>(archive) ??
        main.current?.querySelector<HTMLElement>(archive);
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "nearest" });
    },
  }));
  const choices = {
    people: having.flatMap(({ page }) => (page?.threads ?? []).flatMap(({ people }) => people)),
    places,
    accounts,
  };
  const clear = () => {
    end();
    onClear();
  };
  const isNothing =
    sought !== undefined &&
    isSet(sought.filters) &&
    having.every(({ found }) => found?.given && resultsIn(found).length === 0);
  const looks = [
    "page",
    isEverything && "everything",
    isSearch && "results",
    side && `from-${side}`,
  ];
  return (
    <Smooth>
      <main className={looks.filter(Boolean).join(" ")} ref={main}>
        <h1 className="spoken" ref={heading} tabIndex={-1}>
          {name}
        </h1>
        {isEverything && (
          <SearchBox
            sought={sought}
            choices={choices}
            filtering={filtering}
            onSearch={onSearch}
            onClear={clear}
          />
        )}
        {tab && tab.lists.length > 1 && (
          <nav className={tab === WAITING ? "parts" : "places"} aria-label={tab.name}>
            {tab.lists.map((one) => (
              <Link
                key={one.id}
                to={one.path}
                current={one === list ? "page" : undefined}
                onPress={() => onGo(one.path)}
              >
                <Icon name={one.icon ?? one.id} />
                {/* The tab has its name already. */}
                <span>{one.name === tab.name ? "All" : one.name}</span>
                <HowMany count={sumOf(counts, [one])} />
              </Link>
            ))}
            {isEverything && menu}
          </nav>
        )}
        {sought && (
          <output className="left-out">
            {withoutGone(sought.filters, accounts) !== sought.filters &&
              "A label that you chose isn’t there any more, so a search leaves it out."}
          </output>
        )}
        {failed && isHere && !isSearch && (
          <p className="notice" role="alert">
            Couldn’t refresh. This is the list as it was.
          </p>
        )}
        {having.length === 0 && (
          <p className="aside" role="alert">
            This label isn’t there any more.
          </p>
        )}
        {having.length > 0 &&
          !isHere &&
          (failed && !refreshing ? (
            <Failed what="Couldn’t get this list." onAgain={onAgain} />
          ) : (
            <output>Loading…</output>
          ))}
        {isHere && isSwept && <SweepDone waiting={waiting} onGo={onGo} />}
        {isHere &&
          !isSwept &&
          (having.length === 1
            ? having.map((account) => (
                <Threads key={account.id} account={account} list={list} {...row} {...more} />
              ))
            : having.map((account) => (
                <Named key={account.id} account={account} list={list} {...row} {...more} />
              )))}
        {isNothing && (
          <ClearFilters
            onPress={() => {
              const plain = { ...sought, filters: NO_FILTERS };
              if (isSearchable(plain)) {
                onSearch(plain);
              } else {
                clear();
              }
            }}
          />
        )}
      </main>
      {/* It is always there, as a screen reader says only what changes in it. */}
      <p className="spoken" aria-live="polite">
        {isChoosing &&
          [`${chosen.length} chosen`, whyNotAll(chosen.length, all.length, isMore)]
            .filter(Boolean)
            .join(". ")}
      </p>
      {isChoosing && (
        <ChooseBar
          chosen={chosen}
          all={all.length}
          more={isMore}
          day={
            isOfOne
              ? dayOn(
                  chosen.map(({ thread }) => thread),
                  ofFirst?.zone,
                  now,
                )
              : undefined
          }
          canMoveTo={canMoveTo}
          onAll={choosing.chooseAll}
          onEnd={end}
          onMove={moveAll}
          onLabel={() => label(chosen)}
          onFlag={() => void many.flagAll(chosen)}
          onSeen={() => void many.markAll(chosen)}
        />
      )}
      {puttingOff && zone && (
        <PickDay
          threads={puttingOff.threads.map(({ thread }) => thread)}
          zones={[zone, ...otherZones]}
          onPick={putOff}
          onClose={() => {
            // The row that it was asked in has gone.
            left.set({ wanted: puttingOff.path !== undefined });
            setPuttingOff(undefined);
          }}
        />
      )}
      {ofLabelled && (
        <PickLabels
          labels={ofLabelled.labels}
          threads={labelled.map(({ thread }) => thread)}
          onPicked={(picked) => void many.labelAll(labelled, picked)}
          onManage={() => {
            setLabelling(undefined);
            onManage(ofLabelled.id);
          }}
          onClose={() => setLabelling(undefined)}
        />
      )}
    </Smooth>
  );
}

/** Whether some threads are all of one account. */
const areOfOne = ([first, ...rest]: Chosen[]) =>
  rest.every(({ at }) => at.account === first?.at.account);

/** What a card shows: a thread, or in Sweep those of one sender. */
interface Card {
  /** That of its thread, or for several one of its own, which is no address. */
  path: string;
  isFold: boolean;
  threads: Chosen[];
}

/** The threads of an account, the newest first, as the user can choose them. */
const chosenOf = ({ id, page }: Pick<Listed, "id" | "page">) =>
  (page?.threads ?? []).map((thread): Chosen => ({
    at: { account: id, thread: thread.id },
    thread,
  }));

/** Only Sweep has batches, and only there do threads fold. Each batch begins with all its cards folded. */
function cardsOf({ id, page, batch }: Listed): Card[] {
  return foldTogether(chosenOf({ id, page }), ({ thread }) => (batch ? thread : undefined)).flatMap(
    (those) => {
      const [first] = those;
      if (!first) {
        return [];
      }
      const isFold = those.length > 1;
      const path = isFold
        ? `fold/${id}/${batch?.nth}/${foldsWith(first.thread)}`
        : threadPath(first.at);
      return [{ path, isFold, threads: those }];
    },
  );
}

const rowsIn = (within: HTMLElement | null) => [
  ...(within?.querySelectorAll<HTMLElement>(".row") ?? []),
];
/** What opens or unfolds a card, or while the user chooses, what chooses it. */
const toFocus = (row: HTMLElement | undefined) =>
  row?.querySelector<HTMLElement>(":is(a, button).thread") ??
  row?.querySelector<HTMLElement>(".pick");

/** What each row needs, whichever thread it has. */
interface RowNeeds extends FrontNeeds {
  now: Date;
  /** Whether each thread says which place it is in. */
  saysWhere: boolean;
  /** The paths of the chosen threads, while the user chooses. */
  chosen: ReadonlySet<string> | undefined;
  /** `threads` are those of the card at `path`. */
  onChoose: (path: string, threads: string[]) => void;
  onClose: () => void;
  onOpen: (path: string) => void;
  onMove: (at: ThreadAddress, thread: Thread, place: string) => void;
}

/** What each account needs besides. */
interface MoreNeeds {
  onOlder: (account: string) => void;
  onSearchAgain: (account: string) => void;
  onSearchBack: (account: string) => void;
  /** It is the only account, so older threads come when the user is near the end. */
  isAlone: boolean;
  /** These are for a batch of Sweep. */
  onArchive: ((those: Chosen[]) => void) | undefined;
  onLeave: (account: string) => void;
  onShowNew: (account: string) => void;
  unfolded: ReadonlySet<string>;
  onUnfold: (path: string) => void;
  onMoveCard: (card: Card, place: string) => void;
}

/** One of several accounts, under its name. */
function Named({
  account,
  list,
  ...row
}: RowNeeds &
  MoreNeeds & {
    account: Listed;
    list: List;
  }) {
  const id = useId();
  const count = sumOf(account.counts, [list]);
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>
        <bdi>{account.name}</bdi>
        {count && <small> {howMany(count)}</small>}
      </h2>
      <Threads account={account} list={list} {...row} />
    </section>
  );
}

function Threads({
  account,
  list,
  onOlder,
  onSearchAgain,
  onSearchBack,
  isAlone,
  onArchive,
  onLeave,
  onShowNew,
  unfolded,
  onUnfold,
  onMoveCard,
  ...row
}: RowNeeds &
  MoreNeeds & {
    account: Listed;
    list: List;
  }) {
  const { id, zone, page, older, labels, batch, found } = account;
  const near = found && nearIn(found);
  // An account that is new here comes with the next answer.
  const { threads, more } = page ?? { threads: [], more: false };
  /** Without an order of its own, a list is all in one. */
  const all: Group[] = [{ key: "all", heading: undefined, threads }];
  const groups = orderOf(list)?.group(threads, row.now, zone) ?? (threads.length > 0 ? all : []);
  const box = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** How many there were when the user pressed the button. */
  const asked = useRef<number>(undefined);
  const get = useCallback(() => onOlder(id), [onOlder, id]);
  const waits = isAlone && more && older === undefined;
  useEffect(() => {
    if (!waits || !button.current) {
      return undefined;
    }
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) {
          get();
        }
      },
      // Three screens before the end, so that they are mostly there before a user who scrolls fast.
      { rootMargin: "0px 0px 300% 0px" },
    );
    // This says at once whether it is near already, as after a page with few threads.
    watcher.observe(button.current);
    return () => watcher.disconnect();
  }, [waits, get]);
  const cardOf = (card: Card) => {
    const rows = card.threads.map(({ at, thread }) => (
      <Row
        key={thread.id}
        at={at}
        thread={thread}
        zone={zone}
        labels={labels}
        isNear={near?.has(thread.id)}
        {...row}
      />
    ));
    const paths = card.threads.map(({ at }) => threadPath(at));
    return card.isFold ? (
      <Fold
        key={card.path}
        {...row}
        path={card.path}
        threads={card.threads.map(({ thread }) => thread)}
        labels={labels}
        isOpen={unfolded.has(card.path)}
        ticked={tickedOf(paths, row.chosen)}
        onOpen={() => onUnfold(card.path)}
        onChoose={() => row.onChoose(card.path, paths)}
        onMove={(place) => onMoveCard(card, place)}
      >
        {rows}
      </Fold>
    ) : (
      rows[0]
    );
  };
  // Several accounts have a heading each already.
  const Heading = isAlone ? "h2" : "h3";
  const isComing = older === "loading" || (found?.back !== undefined && "asking" in found.back);
  // The focus goes on to the first that came, and doesn't stay on the button after them. If none came, the button may be
  // gone, and it goes to the last there is.
  useLayoutEffect(() => {
    if (!isComing && asked.current !== undefined) {
      const rows = rowsIn(box.current);
      const first =
        rows[asked.current] ?? (document.activeElement === document.body && rows.at(-1));
      asked.current = undefined;
      toFocus(first || undefined)?.focus({ preventScroll: true });
    }
  }, [isComing]);
  return (
    <>
      {found && (
        <FoundStart found={found} here={threads.length} onAgain={() => onSearchAgain(id)} />
      )}
      {threads.length === 0 && !more && !batch?.waits && !found && (
        <p className="aside">There’s nothing here.</p>
      )}
      {batch && <BatchStart account={id} batch={batch} onShowNew={() => onShowNew(id)} />}
      {groups.map(({ key, heading, threads: those }) => (
        <Fragment key={key}>
          {heading !== undefined && <Heading className="day">{heading}</Heading>}
          <ul ref={box}>
            {cardsOf({ ...account, page: { threads: those, more: false } }).map(cardOf)}
          </ul>
        </Fragment>
      ))}
      {batch && !row.chosen && (
        <BatchEnd
          batch={batch}
          here={threads.length}
          older={older}
          isAlone={isAlone}
          onArchive={onArchive && (() => onArchive(chosenOf(account)))}
          onLeave={() => onLeave(id)}
          onOlder={get}
        />
      )}
      {found && (
        <FoundEnd
          found={found}
          onBack={() => {
            asked.current = threads.length;
            onSearchBack(id);
          }}
        />
      )}
      {more && (
        <OlderButton
          ref={button}
          what="threads"
          state={older}
          onPress={() => {
            asked.current = threads.length;
            get();
          }}
        />
      )}
    </>
  );
}

/** How much of a card is chosen, or nothing if the user isn't choosing. */
function tickedOf(paths: string[], chosen: ReadonlySet<string> | undefined): Ticked | undefined {
  const number = paths.filter((path) => chosen?.has(path)).length;
  return chosen && (number === 0 ? "none" : number < paths.length ? "some" : "all");
}

/** One thread. All its text comes from outside, so each part is kept to its own direction. */
function Row({
  at,
  thread,
  zone,
  labels,
  isNear = false,
  now,
  saysWhere,
  chosen,
  onChoose,
  onClose,
  onOpen,
  onMove,
  ...front
}: RowNeeds & {
  at: ThreadAddress;
  thread: Thread;
  zone: Zone;
  /** Those of its account. */
  labels: OwnLabel[];
  /** A search found it only by what it means. */
  isNear?: boolean | undefined;
}) {
  const own = labelsOn(thread, labels);
  const { subject, preview, count, seen, lastAt } = thread;
  const names = thread.people.map(shownName);
  const [first = "Unknown sender"] = names;
  const path = threadPath(at);
  const place = saysWhere ? placeName(thread.place) : undefined;
  const day = dayOn([thread], zone, now);
  const where = thread.place === DAY.id && day ? `Coming back ${day}` : `In ${place}`;
  const ticked = tickedOf([path], chosen);
  const looks = [
    "row",
    ...looksOf(path, front, chosen !== undefined),
    ticked === "all" && "chosen",
  ];
  const called = visible(subject) ? subject : "(no subject)";
  const look = seen ? "thread" : "thread unseen";
  const box = useRef<HTMLLIElement>(null);
  useDismiss(box, front.moving === path, onClose);
  const text = (
    <>
      <div className="who">
        <span className="names">
          <Listing texts={names.length === 0 ? [first] : names} />
        </span>
        {count > 1 && (
          <span className="count">
            <span aria-hidden="true">{count}</span>
            <span className="spoken">{count} messages</span>
          </span>
        )}
      </div>
      <span className="when">
        {isFlagged(thread) && (
          <>
            <span className="flagged">
              <Icon name="flag" />
            </span>
            <span className="spoken">Flagged </span>
          </>
        )}
        <time dateTime={lastAt}>{shortTime(lastAt, now)}</time>
      </span>
      <p className="subject">
        {!seen && (
          <>
            <Unseen />{" "}
          </>
        )}
        <Subject text={subject} />
      </p>
      {visible(preview) && (
        <p className="preview">
          <bdi>{preview}</bdi>
        </p>
      )}
      {(place !== undefined || own.length > 0 || isNear) && (
        <p className="where">
          {place !== undefined && <span>{where}</span>}
          {isNear && (
            <span>
              {place !== undefined && <span aria-hidden="true">· </span>}
              Close in meaning
            </span>
          )}
          <CardLabels labels={own} />
        </p>
      )}
    </>
  );
  return (
    <li ref={box} className={looks.filter(Boolean).join(" ")} data-path={path}>
      <Front
        {...front}
        path={path}
        name={first}
        chooses={`Choose: ${called}`}
        moves={`Move: ${called}`}
        ticked={ticked}
        here={thread.place}
        day={day}
        onChoose={() => onChoose(path, [path])}
        onMove={(to) => onMove(at, thread, to)}
      >
        {chosen ? (
          <div className={look}>{text}</div>
        ) : (
          <Link to={path} className={look} onPress={() => onOpen(path)}>
            {text}
          </Link>
        )}
      </Front>
    </li>
  );
}
