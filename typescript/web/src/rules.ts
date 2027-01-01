import {
  type AccountRules,
  Busy,
  type Core,
  NotThere,
  type Rule,
  type RuleParts,
  type RulePosition,
  TooMany,
  Unsure,
  Wrong,
} from "./core";
import { saysProblem } from "./words";

/** How many rules core lets an account have. */
const MOST = 200;

/** The rules of an account, as the user sees them. */
export type RulesSeen =
  | { state: "loading" }
  | { state: "failed" }
  /** `isOld` says that they couldn't be got again, and `isLoading` that they are being got. */
  | { state: "shown"; rules: AccountRules; isOld: boolean; isLoading: boolean };

/** What core calls all that a rule is made of. */
export type RuleNames = RuleParts | "loading" | "failed";

type Lists = AccountRules["lists"];
export type Way = "up" | "down";

/** Where a rule was in its list, by the IDs of those around it. The nearest is first. */
export interface Spot {
  above: string[];
  below: string[];
}

/** A change to a rule that the user asked for. It shows from then on, and is dropped if core refuses it. */
interface Edit {
  account: string;
  /** Doing it again changes nothing. */
  apply: (lists: Lists) => Lists;
  /** Whether the lists are as the user asked. */
  isDone: (lists: Lists) => boolean;
  /** It gives the rule as core has it then, if core says. `now` gives the lists as core has them. */
  send: (core: Core, now: Now) => Promise<Rule | undefined>;
  says: (error: unknown) => string;
}

interface Now {
  lists: () => Lists;
  /** Gets them from core again. */
  again: () => Promise<void>;
}

/** The rules of each account, with the changes that core hasn't answered yet. Each change gives why it didn't happen, if so. */
export interface Rules {
  /** Gets the rules of an account. */
  load: (account: string) => Promise<void>;
  of: (account: string) => RulesSeen;
  /** Gets the names again. The browser keeps them, and core only says whether they are still current. */
  loadNames: () => Promise<void>;
  names: () => RuleNames;
  turn: (account: string, rule: Rule, isOn: boolean) => Promise<string | undefined>;
  /** Moves a rule past the one that is over or under it. */
  move: (account: string, rule: Rule, way: Way) => Promise<string | undefined>;
  remove: (account: string, rule: Rule) => Promise<string | undefined>;
  /** Adds a rule again that was deleted, where it was. */
  putBack: (account: string, rule: Rule, spot: Spot) => Promise<string | undefined>;
  spotOf: (account: string, rule: Rule) => Spot;
  clear: () => void;
}

/**
 * All that goes to core about the rules of an account goes one after the other, so what core answers is never older than
 * what is known already. `lang` is the language of the page. `redraw` is called at each change, and `failed` with each error, as the login may have ended.
 */
export function openRules(
  coreNow: () => Core | undefined,
  lang: string,
  redraw: () => void,
  failed: (error: unknown) => void,
): Rules {
  const known = new Map<string, AccountRules>();
  const queues = new Map<string, Promise<unknown>>();
  const loading = new Map<string, Promise<void>>();
  /** Those that couldn't be got the last time. */
  const old = new Set<string>();
  /** A change had no answer, so nobody knows whether core did it. */
  const unsure = new Set<string>();
  let waiting: Edit[] = [];
  /** The rules that were deleted, by their account and ID, as core had them then. They can have changed on another device. */
  const deleted = new Map<string, Rule>();
  let names: RuleNames = "loading";
  let naming: Promise<void> | undefined;
  /** Another login has nothing to do with what was asked before it. */
  let login = {};

  function enqueue<T>(account: string, work: () => Promise<T>): Promise<T> {
    const mine = (queues.get(account) ?? Promise.resolve()).then(work);
    queues.set(
      account,
      mine.catch(() => undefined),
    );
    return mine;
  }

  async function get(account: string): Promise<void> {
    const mine = login;
    try {
      const all = await core().rules(account);
      if (mine === login) {
        known.set(account, all);
        old.delete(account);
        unsure.delete(account);
      }
    } catch (error) {
      if (mine === login) {
        old.add(account);
      }
      throw error;
    }
  }

  function core(): Core {
    const one = coreNow();
    if (!one) {
      throw new Unsure("there is no login");
    }
    return one;
  }

  function load(account: string): Promise<void> {
    const had = loading.get(account);
    if (had) {
      return had;
    }
    const mine = login;
    const getting = enqueue(account, async () => {
      try {
        if (mine === login) {
          await get(account);
        }
      } catch (error) {
        report(mine, error);
      }
      if (mine === login) {
        loading.delete(account);
        redraw();
      }
    });
    loading.set(account, getting);
    // It says again that it is loading, if it had failed.
    redraw();
    return getting;
  }

  function loadNames(): Promise<void> {
    if (naming) {
      return naming;
    }
    naming = getNames(login);
    if (names === "failed") {
      names = "loading";
      redraw();
    }
    return naming;
  }

  async function getNames(mine: object): Promise<void> {
    let now: RuleNames;
    try {
      // Not at once, as `naming` has to be there before this can end.
      await Promise.resolve();
      now = await core().ruleParts(lang);
    } catch (error) {
      report(mine, error);
      // Those that there are stay, if they can't be got again.
      now = typeof names === "object" ? names : "failed";
    }
    if (mine === login) {
      naming = undefined;
      names = now;
      redraw();
    }
  }

  function report(mine: object, error: unknown): void {
    if (mine === login) {
      failed(error);
    }
  }

  const listsOf = (account: string): Lists => known.get(account)?.lists ?? [];
  const listsSeen = (account: string): Lists =>
    waiting
      .filter((edit) => edit.account === account)
      .reduce((lists, edit) => edit.apply(lists), listsOf(account));

  function change(edit: Edit): Promise<string | undefined> {
    const { account } = edit;
    const mine = login;
    waiting = [...waiting, edit];
    redraw();
    return enqueue(account, async () => {
      if (mine !== login) {
        return undefined;
      }
      let error: unknown;
      let now: Rule | undefined;
      let isDone = false;
      try {
        if (unsure.has(account)) {
          await get(account);
        }
        now = await edit.send(core(), {
          lists: () => listsOf(account),
          again: () => get(account),
        });
        isDone = true;
      } catch (why) {
        error = why;
        report(mine, error);
        if (error instanceof Unsure) {
          unsure.add(account);
        }
        try {
          // What core has now says whether it was done all the same.
          if (mine === login) {
            await get(account);
            isDone = edit.isDone(listsOf(account));
          }
        } catch (again) {
          report(mine, again);
        }
      }
      if (mine !== login) {
        return undefined;
      }
      waiting = waiting.filter((one) => one !== edit);
      if (isDone) {
        keep(account, edit.apply(listsOf(account)), now);
      }
      redraw();
      return isDone ? undefined : edit.says(error);
    });
  }

  /** Keeps the lists, with what core says of one rule. */
  function keep(account: string, lists: Lists, now: Rule | undefined): void {
    const all = known.get(account);
    if (all) {
      const kept = now ? withRule(lists, now.id, () => now) : lists;
      known.set(account, { ...all, lists: kept });
    }
  }

  return {
    load,
    loadNames,
    names: () => names,
    of: (account) => {
      const all = known.get(account);
      if (all) {
        return {
          state: "shown",
          rules: { ...all, lists: listsSeen(account) },
          isOld: old.has(account) && !loading.has(account),
          isLoading: loading.has(account),
        };
      }
      return { state: old.has(account) && !loading.has(account) ? "failed" : "loading" };
    },
    turn: (account, { id, name, problem }, isOn) =>
      change({
        account,
        apply: (lists) => withRule(lists, id, (rule) => ({ ...rule, enabled: isOn })),
        isDone: (lists) => findRule(lists, id)?.enabled === isOn,
        send: (to) => to.changeRule(account, id, { enabled: isOn }),
        says: (error) =>
          trouble(error, name, `turned ${isOn ? "on" : "off"}`, {
            wrong:
              problem === undefined
                ? "jmail doesn’t take its steps any more."
                : `${saysProblem(problem)}.`,
          }),
      }),
    move: async (account, { id, name }, way) => {
      const { above, below } = spotIn(listsSeen(account), id);
      const [past] = way === "up" ? above : below;
      if (past === undefined) {
        return undefined;
      }
      const position: RulePosition = way === "up" ? { before: past } : { after: past };
      return change({
        account,
        apply: (lists) => moved(lists, id, position),
        isDone: (lists) => isAt(lists, id, position),
        send: (to) => to.changeRule(account, id, { position }),
        says: (error) =>
          trouble(error, name, "moved", { wrong: "Your rules were changed somewhere else." }),
      });
    },
    remove: (account, { id, name }) => {
      deleted.delete(`${account}/${id}`);
      return change({
        account,
        apply: (lists) => without(lists, id),
        isDone: (lists) => !findRule(lists, id),
        send: async (to) => {
          const was = await to.deleteRule(account, id);
          if (was) {
            deleted.set(`${account}/${id}`, was);
          }
          return undefined;
        },
        says: (error) => trouble(error, name, "deleted"),
      });
    },
    putBack: (account, rule, spot) => {
      // It can still be on its way out, so core may not have said yet.
      const was = () => deleted.get(`${account}/${rule.id}`) ?? rule;
      return change({
        account,
        apply: (lists) => withSpot(lists, was(), spot),
        isDone: (lists) => findRule(lists, rule.id) !== undefined,
        send: async (to, now) => {
          // It may never have been deleted.
          const there = findRule(now.lists(), rule.id);
          return there ?? create(to, account, was(), spot, now);
        },
        says: (error) =>
          trouble(error, rule.name, "brought back", {
            wrong: "jmail doesn’t take it as it was.",
          }),
      });
    },
    spotOf: (account, { id }) => spotIn(listsSeen(account), id),
    clear: () => {
      login = {};
      waiting = [];
      names = "loading";
      naming = undefined;
      for (const all of [known, queues, loading, old, unsure, deleted]) {
        all.clear();
      }
    },
  };
}

/** Core may have a newer version of the default rule that it is a copy of, or not have the rules that were beside it. */
async function create(
  core: Core,
  account: string,
  { problem: _problem, from, ...rule }: Rule,
  spot: Spot,
  now: Now,
  isCopy = from !== undefined,
  most = 3,
): Promise<Rule> {
  try {
    return await core.createRule(account, {
      ...rule,
      ...(from && isCopy && { from: { id: from.id, rev: from.rev } }),
      position: positionOf(now.lists(), rule.when, spot),
    });
  } catch (error) {
    const places = error instanceof Wrong ? error.places : [];
    const isNoCopy = isCopy && places.some((place) => place.startsWith("/from"));
    const isMoved = places.some((place) => place.startsWith("/position"));
    if (most <= 1 || !(isNoCopy || isMoved)) {
      throw error;
    }
    if (isMoved) {
      await now.again();
    }
    return create(
      core,
      account,
      { ...rule, ...(from && { from }) },
      spot,
      now,
      isCopy && !isNoCopy,
      most - 1,
    );
  }
}

const findRule = (lists: Lists, id: string): Rule | undefined =>
  lists.flatMap(({ rules }) => rules).find((rule) => rule.id === id);

const withRule = (lists: Lists, id: string, become: (rule: Rule) => Rule): Lists =>
  lists.map((list) => ({
    ...list,
    rules: list.rules.map((rule) => (rule.id === id ? become(rule) : rule)),
  }));

const without = (lists: Lists, id: string): Lists =>
  lists.map((list) => ({ ...list, rules: list.rules.filter((rule) => rule.id !== id) }));

function spotIn(lists: Lists, id: string): Spot {
  const ids =
    lists.find(({ rules }) => rules.some((rule) => rule.id === id))?.rules.map((rule) => rule.id) ??
    [];
  const nth = ids.indexOf(id);
  return { above: ids.slice(0, Math.max(0, nth)).toReversed(), below: ids.slice(nth + 1) };
}

/** Where a rule is to go, from those that were beside it and are still there. */
function positionOf(lists: Lists, when: string, { above, below }: Spot): RulePosition {
  const ids = new Set(lists.find((list) => list.when === when)?.rules.map(({ id }) => id));
  const after = above.find((id) => ids.has(id));
  if (after !== undefined) {
    return { after };
  }
  const before = below.find((id) => ids.has(id));
  return before === undefined ? { at: "first" } : { before };
}

/** Puts a rule in its list. If what it is to be beside isn't there, nothing changes. */
function put(rules: Rule[], rule: Rule, { before, after }: RulePosition): Rule[] {
  const nth = before ?? after;
  const place = nth === undefined ? 0 : rules.findIndex(({ id }) => id === nth);
  return place < 0 ? rules : rules.toSpliced(after === undefined ? place : place + 1, 0, rule);
}

function moved(lists: Lists, id: string, position: RulePosition): Lists {
  const rule = findRule(lists, id);
  const beside = findRule(lists, position.before ?? position.after ?? "");
  return rule && beside && !isAt(lists, id, position)
    ? without(lists, id).map((list) =>
        list.when === rule.when ? { ...list, rules: put(list.rules, rule, position) } : list,
      )
    : lists;
}

function isAt(lists: Lists, id: string, { before, after }: RulePosition): boolean {
  const { above, below } = spotIn(lists, id);
  return (
    (before ?? after) !== undefined &&
    (before === undefined ? above : below)[0] === (before ?? after)
  );
}

const withSpot = (lists: Lists, rule: Rule, spot: Spot): Lists =>
  findRule(lists, rule.id)
    ? lists
    : lists.map((list) =>
        list.when === rule.when
          ? { ...list, rules: put(list.rules, rule, positionOf(lists, rule.when, spot)) }
          : list,
      );

/** Why something wasn't done to a rule. */
function trouble(
  error: unknown,
  name: string,
  done: string,
  { wrong = "Something went wrong. Try again." }: { wrong?: string } = {},
): string {
  return `“${name}” wasn’t ${done}. ${why()}`;
  function why(): string {
    if (error instanceof NotThere) {
      return "It isn’t there any more.";
    }
    if (error instanceof TooMany) {
      return `You can have up to ${MOST} rules.`;
    }
    if (error instanceof Wrong) {
      return wrong;
    }
    return error instanceof Unsure && !(error instanceof Busy)
      ? "Couldn’t reach jmail. Try again."
      : "Something went wrong. Try again.";
  }
}
