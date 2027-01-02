import {
  type AccountRules,
  Busy,
  type Core,
  type DefaultRule,
  IdTaken,
  NotThere,
  type Rule,
  type RuleChange,
  type RuleMistake,
  type RuleParts,
  type RulePosition,
  type StartingRules,
  TooMany,
  Unsure,
  Wrong,
} from "./core";
import type { Content } from "./draft";
import { idFor, isSame, type Spot } from "./starting";
import { saysProblem } from "./words";

/** How many rules core lets an account have. */
const MOST = 200;

/** The rules of an account, as the user sees them. */
export type RulesSeen =
  | { state: "loading" }
  | { state: "failed" }
  /** `isOld` says that they couldn't be got again, and `isLoading` that they are being got. */
  | { state: "shown"; rules: AccountRules; isOld: boolean; isLoading: boolean };

/** Something that core gives, and that is the same for every account. */
type Shared<T> = T | "loading" | "failed";
/** What core calls all that a rule is made of. */
export type RuleNames = Shared<RuleParts>;
export type StartingSeen = Shared<StartingRules>;

type Lists = AccountRules["lists"];
export type Way = "up" | "down";

/** What the user can write in a rule themselves. */
export type RuleEdit = Pick<RuleChange, keyof Content>;

/** Why a rule isn't as the user wrote it. */
export interface Refused {
  why: string;
  mistakes: RuleMistake[];
  /** What was sent of a new rule, if nobody knows whether core made it. */
  sent?: Rule[];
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
  /** Gets the starting rules again, and gives the version that one has now. */
  revOf: (starting: string) => Promise<number | undefined>;
}

/** The rules of each account, with the changes that core hasn't answered yet. Each change gives why it didn't happen, if so. */
export interface Rules {
  /** Gets the rules of an account. */
  load: (account: string) => Promise<void>;
  of: (account: string) => RulesSeen;
  /** Gets the names again. The browser keeps them, and core only says whether they are still current. */
  loadNames: () => Promise<void>;
  /** Gets the starting rules again. It gives them only if core just did. */
  loadStarting: () => Promise<StartingRules | undefined>;
  names: () => RuleNames;
  starting: () => StartingSeen;
  turn: (account: string, rule: Rule, isOn: boolean) => Promise<string | undefined>;
  /** Moves a rule past the one that is over or under it. */
  move: (account: string, rule: Rule, way: Way) => Promise<string | undefined>;
  remove: (account: string, rule: Rule) => Promise<string | undefined>;
  /** Adds a rule again that was deleted, where it was. */
  putBack: (account: string, rule: Rule, spot: Spot) => Promise<string | undefined>;
  /** Adds a copy of a starting rule. If nothing that it goes beside is there, it goes last. */
  add: (account: string, rule: Rule, spot: Spot) => Promise<string | undefined>;
  /** Deletes a rule that was added just now, if it was. */
  takeOut: (account: string, rule: Rule) => Promise<string | undefined>;
  /** Gives a rule the steps and the description of its starting rule. */
  take: (account: string, rule: Rule, now: DefaultRule) => Promise<string | undefined>;
  /** Gives a rule back the steps and the description that it had, if it has those that it was given. */
  takeBack: (account: string, was: Rule, taken: DefaultRule) => Promise<string | undefined>;
  /** Gives a rule what the user changed in it. If core refuses that, it may say where. */
  edit: (account: string, rule: Rule, changes: RuleEdit) => Promise<Refused | undefined>;
  /**
   * Makes a rule, which shows only once core has it. It gives the rule as it is then. `sent` is what an earlier try said of
   * it. If core made the rule then, it is given what is wanted now, so that there aren't two.
   */
  make: (
    account: string,
    wanted: Content & Pick<Rule, "when">,
    spot: Spot,
    sent?: Rule[],
  ) => Promise<{ made: Rule } | Refused>;
  /** Deletes a rule that was made just now, unless somebody changed what it says since. */
  unmake: (account: string, rule: Rule) => Promise<string | undefined>;
  /** Has core note that the user saw this version of the starting rule, and keeps the steps. */
  keepMine: (account: string, rule: Rule, now: DefaultRule) => Promise<string | undefined>;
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
  const names = share((to) => to.ruleParts(lang));
  const starting = share((to) => to.startingRules());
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

  /** Something that is the same for every account. What there is of it stays if it can't be got again. */
  function share<T extends object>(ask: (to: Core) => Promise<T>) {
    let has: Shared<T> = "loading";
    let getting: Promise<T | undefined> | undefined;
    const getNow = async (mine: object): Promise<T | undefined> => {
      let came: T | undefined;
      try {
        // Not at once, as `getting` has to be there before this can end.
        await Promise.resolve();
        came = await ask(core());
      } catch (error) {
        report(mine, error);
      }
      if (mine !== login) {
        return undefined;
      }
      getting = undefined;
      has = came ?? (typeof has === "object" ? has : "failed");
      redraw();
      return came;
    };
    return {
      has: () => has,
      load: (): Promise<T | undefined> => {
        if (getting) {
          return getting;
        }
        getting = getNow(login);
        if (has === "failed") {
          has = "loading";
          redraw();
        }
        return getting;
      },
      clear: () => {
        has = "loading";
        getting = undefined;
      },
    };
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
          revOf: async (id) => {
            await starting.load();
            const all = starting.has();
            if (typeof all !== "object") {
              throw new Unsure("there are no starting rules");
            }
            return all.lists.flatMap(({ rules }) => rules).find((one) => one.id === id)?.rev;
          },
        });
        isDone = true;
      } catch (why) {
        error = why;
        report(mine, error);
        if (error instanceof Unsure) {
          unsure.add(account);
        }
        if (isOldVersion(error)) {
          await starting.load();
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
    loadNames: async () => {
      await names.load();
    },
    loadStarting: starting.load,
    names: names.has,
    starting: starting.has,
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
        apply: (lists) => withSpot(lists, was(), spot, "first"),
        isDone: (lists) => findRule(lists, rule.id) !== undefined,
        send: async (to, now) => {
          // It may never have been deleted.
          const there = findRule(now.lists(), rule.id);
          return there ?? create(to, account, was(), spot, now, "first");
        },
        says: (error) =>
          trouble(error, rule.name, "brought back", {
            wrong: "jmail doesn’t take it as it was.",
          }),
      });
    },
    add: (account, rule, spot) =>
      change({
        account,
        apply: (lists) => withSpot(lists, rule, spot, "last"),
        isDone: (lists) => hasCopy(lists, rule),
        send: (to, now) => create(to, account, rule, spot, now, "last"),
        says: (error) =>
          trouble(error, rule.name, "added", {
            wrong: isOldVersion(error)
              ? "It has changed just now. Look at its new steps."
              : "jmail doesn’t take it.",
          }),
      }),
    takeOut: (account, rule) =>
      change({
        account,
        apply: (lists) => (hasCopy(lists, rule) ? without(lists, rule.id) : lists),
        isDone: (lists) => !hasCopy(lists, rule),
        send: async (to, now) => {
          // By now core has answered the call that added it, and may have refused.
          if (hasCopy(now.lists(), rule)) {
            await to.deleteRule(account, rule.id);
          }
          return undefined;
        },
        says: (error) => trouble(error, rule.name, "taken out"),
      }),
    take: (account, { id, name }, { id: source, rev, steps, description }) =>
      change({
        account,
        apply: (lists) =>
          withRule(lists, id, (rule) => ({
            ...described(rule, description),
            steps,
            from: { id: source, rev, edited: false },
          })),
        isDone: (lists) => {
          const now = findRule(lists, id);
          return now !== undefined && now.from?.rev === rev && isSame(now.steps, steps);
        },
        send: (to) =>
          to.changeRule(account, id, {
            steps,
            description: description ?? "",
            from: { id: source, rev },
          }),
        says: (error) =>
          trouble(error, name, "changed", {
            wrong: isOldVersion(error) ? CHANGED_AGAIN : "jmail doesn’t take the new steps.",
          }),
      }),
    takeBack: (account, { id, name, steps, description }, taken) => {
      const hasTaken = (lists: Lists) => isSame(findRule(lists, id)?.steps ?? [], taken.steps);
      return change({
        account,
        apply: (lists) =>
          hasTaken(lists)
            ? withRule(lists, id, ({ from, ...rule }) => ({
                ...described(rule, description),
                steps,
                ...(from && { from: { ...from, edited: true } }),
              }))
            : lists,
        isDone: (lists) => !hasTaken(lists),
        // By now core has answered the call that changed it, and may have refused.
        send: async (to, now) =>
          hasTaken(now.lists())
            ? to.changeRule(account, id, { steps, description: description ?? "" })
            : undefined,
        says: (error) =>
          trouble(error, name, "changed back", {
            wrong: "jmail doesn’t take its old steps any more.",
          }),
      });
    },
    make: async (account, wanted, spot, before = []) => {
      const { lists = [], afterEverything = [] } = known.get(account) ?? {};
      const taken = new Set([...lists.flatMap(({ rules }) => rules), ...afterEverything].map(idOf));
      let rule: Rule = { ...wanted, id: idFor(wanted.name, taken), enabled: true };
      let made: Rule | undefined;
      let mistakes: RuleMistake[] = [];
      let sent = before;
      /** Where one that core made before is to go. */
      let to: RulePosition | undefined;
      const why = await change({
        account,
        apply: (now) => (made ? withSpot(without(now, made.id), made, spot, "last") : now),
        // If core's answer was lost, it can be there all the same.
        isDone: (now) => {
          made = findRule(now, rule.id);
          return made !== undefined && isSameRule(made, rule) && (!to || isAt(now, rule.id, to));
        },
        send: async (asked, now) => {
          const there = before.map(({ id }) => findRule(now.lists(), id));
          const had = there.find((one) => one && before.some((was) => isSent(one, was)));
          if (had) {
            rule = { ...rule, id: had.id };
            sent = [...before, rule];
            const { name, description = "", steps } = rule;
            to = positionOf(without(now.lists(), had.id), rule.when, spot, "last");
            made = await asked.changeRule(account, had.id, {
              name,
              description,
              steps,
              position: to,
            });
            return made;
          }
          for (let most = MOST_IDS; ; most -= 1) {
            sent = [...before, rule];
            try {
              made = await create(asked, account, rule, spot, now, "last");
              return made;
            } catch (error) {
              // With an answer it is sure that there is none, from before either.
              sent = error instanceof Unsure ? sent : [];
              if (most <= 1 || !isBadId(error)) {
                throw error;
              }
              taken.add(rule.id);
              rule = { ...rule, id: idFor(rule.name, taken) };
            }
          }
        },
        says: (error) => {
          mistakes = mistakesOf(error);
          return notSaved(error, rule.name);
        },
      });
      return why === undefined && made ? { made } : { why: why ?? "", mistakes, sent };
    },
    unmake: (account, rule) => {
      const isAsMade = (now: Rule | undefined) => now !== undefined && isSameRule(now, rule);
      return change({
        account,
        apply: (lists) => (isAsMade(findRule(lists, rule.id)) ? without(lists, rule.id) : lists),
        isDone: (lists) => !findRule(lists, rule.id),
        send: async (to, now) => {
          // Another device can have changed it meanwhile.
          await now.again();
          const there = findRule(now.lists(), rule.id);
          if (there && !isAsMade(there)) {
            throw new Wrong("the rule isn't as it was made");
          }
          if (there) {
            await to.deleteRule(account, rule.id);
          }
          return undefined;
        },
        says: (error) =>
          trouble(error, rule.name, "taken out", { wrong: "It has been changed since." }),
      });
    },
    edit: async (account, { id, name }, changes) => {
      let mistakes: RuleMistake[] = [];
      const why = await change({
        account,
        apply: (lists) => withRule(lists, id, (rule) => edited(rule, changes)),
        isDone: (lists) => {
          const now = findRule(lists, id);
          return now !== undefined && isSameRule(now, edited(now, changes));
        },
        send: (to) => to.changeRule(account, id, changes),
        says: (error) => {
          mistakes = mistakesOf(error);
          return notSaved(error, name);
        },
      });
      return why === undefined ? undefined : { why, mistakes };
    },
    keepMine: (account, { id, name }, { id: source, rev }) =>
      change({
        account,
        apply: (lists) =>
          withRule(lists, id, (rule) => ({ ...rule, from: { id: source, rev, edited: true } })),
        isDone: (lists) => findRule(lists, id)?.from?.rev === rev,
        send: (to) => to.changeRule(account, id, { from: { id: source, rev } }),
        says: (error) =>
          trouble(error, name, "kept as it is", {
            wrong: isOldVersion(error) ? CHANGED_AGAIN : "Something went wrong. Try again.",
          }),
      }),
    spotOf: (account, { id }) => spotIn(listsSeen(account), id),
    clear: () => {
      login = {};
      waiting = [];
      names.clear();
      starting.clear();
      for (const all of [known, queues, loading, old, unsure, deleted]) {
        all.clear();
      }
    },
  };
}

/** How many IDs to try for a new rule. Core keeps a few for itself. */
const MOST_IDS = 5;

const isBadId = (error: unknown) =>
  error instanceof IdTaken || mistakesOf(error).some(({ at }) => at === "/id");

const mistakesOf = (error: unknown) => (error instanceof Wrong ? error.mistakes : []);

/** Why what the user wrote wasn't saved. */
const notSaved = (error: unknown, name: string) =>
  trouble(error, name, "saved", {
    wrong:
      mistakesOf(error).length > 0
        ? "Something in it needs fixing first."
        : "jmail doesn’t take it like this.",
  });

const CHANGED_AGAIN = "Its starting rule has changed again just now. Look at the new steps.";

/** Core takes only the version of a starting rule that there is now. */
const isOldVersion = (error: unknown) =>
  error instanceof Wrong && error.mistakes.some(({ at }) => at.startsWith("/from"));

/**
 * Adds a rule. What was beside it may be gone by now, and then it goes beside the next. A deleted rule can be a copy of a
 * starting rule that has changed since. It comes back with its own steps, as a copy that the user keeps as it is.
 */
async function create(
  core: Core,
  account: string,
  { problem: _problem, from, ...rule }: Rule,
  spot: Spot,
  now: Now,
  end: End,
  most = 3,
): Promise<Rule> {
  try {
    return await core.createRule(account, {
      ...rule,
      ...(from && { from: { id: from.id, rev: from.rev } }),
      position: positionOf(now.lists(), rule.when, spot, end),
    });
  } catch (error) {
    const isMoved =
      error instanceof Wrong && error.mistakes.some(({ at }) => at.startsWith("/position"));
    // A rule that the user adds has to be the one that they saw.
    const isOld = isOldVersion(error) && end === "first";
    if (most <= 1 || !(isOld || isMoved)) {
      throw error;
    }
    if (isMoved) {
      await now.again();
    }
    const rev = isOld && from ? await now.revOf(from.id) : from?.rev;
    const source = from && rev !== undefined && { from: { ...from, rev } };
    return create(core, account, { ...rule, ...source }, spot, now, end, most - 1);
  }
}

/** A rule with this description, or with none. */
function described({ description: _was, ...rule }: Rule, description: string | undefined): Rule {
  return { ...rule, ...(description !== undefined && { description }) };
}

/** A rule with what the user wrote. Core works out whether it still has the steps of its starting rule. */
const edited = (rule: Rule, { name, description, steps }: RuleEdit): Rule => ({
  ...(description === undefined ? rule : described(rule, description || undefined)),
  ...(name !== undefined && { name }),
  ...(steps && { steps, ...(rule.from && { from: { ...rule.from, edited: true } }) }),
});

const isSameRule = (one: Rule, other: Rule) =>
  one.name === other.name &&
  one.description === other.description &&
  isSame(one.steps, other.steps);

/** Whether a rule that is there is what was sent. */
const isSent = (now: Rule, sent: Rule) => now.id === sent.id && isSameRule(now, sent);

const idOf = ({ id }: Rule) => id;

const findRule = (lists: Lists, id: string): Rule | undefined =>
  lists.flatMap(({ rules }) => rules).find((rule) => rule.id === id);

/** Whether this copy of a starting rule is there. Another device can have made another rule with the same ID. */
function hasCopy(lists: Lists, { id, from, steps }: Rule): boolean {
  const now = findRule(lists, id);
  return now !== undefined && now.from?.id === from?.id && isSame(now.steps, steps);
}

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

/** Where in a list a rule goes if nothing is there that it was to be beside. */
type End = "first" | "last";

/** Where a rule is to go, from those that are to be beside it and are there. */
function positionOf(lists: Lists, when: string, { above, below }: Spot, end: End): RulePosition {
  const ids = new Set(lists.find((list) => list.when === when)?.rules.map(({ id }) => id));
  const after = above.find((id) => ids.has(id));
  if (after !== undefined) {
    return { after };
  }
  const before = below.find((id) => ids.has(id));
  return before === undefined ? { at: end } : { before };
}

/** Puts a rule in its list. If what it is to be beside isn't there, nothing changes. */
function put(rules: Rule[], rule: Rule, { before, after, at }: RulePosition): Rule[] {
  const nth = before ?? after;
  const end = at === "last" ? rules.length : 0;
  const place = nth === undefined ? end : rules.findIndex(({ id }) => id === nth);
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

function isAt(lists: Lists, id: string, { before, after, at }: RulePosition): boolean {
  const { above, below } = spotIn(lists, id);
  if (at !== undefined) {
    return (at === "first" ? above : below).length === 0;
  }
  return (
    (before ?? after) !== undefined &&
    (before === undefined ? above : below)[0] === (before ?? after)
  );
}

const withSpot = (lists: Lists, rule: Rule, spot: Spot, end: End): Lists =>
  findRule(lists, rule.id)
    ? lists
    : lists.map((list) =>
        list.when === rule.when
          ? { ...list, rules: put(list.rules, rule, positionOf(lists, rule.when, spot, end)) }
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
