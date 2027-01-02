import type { components } from "./core-api";
import type { Login } from "./login";

export type Account = components["schemas"]["Account"];
export type Thread = components["schemas"]["ListedThread"];
export type Person = components["schemas"]["Person"];
export type ReadThread = components["schemas"]["ReadThread"];
export type Message = components["schemas"]["Message"];
export type Body = components["schemas"]["Body"];
export type ThreadPage = components["schemas"]["ThreadPage"];
export type MessagesChange = components["schemas"]["MessagesChange"];
export type ThreadChange = components["schemas"]["ThreadChange"];
export type ModifiedThread = components["schemas"]["ModifiedThread"];
/** What a person called a label, by its ID. */
export type LabelName = components["schemas"]["LabelName"];
/** A label with how many threads it is on. */
export type Label = components["schemas"]["Label"];
/** What jmail does by itself when something happens. */
export type Rule = components["schemas"]["Rule"];
/** All rules of an account, and those that core adds. */
export type AccountRules = components["schemas"]["AccountRules"];
/** What a rule can be made of, with names in one language. */
export type RuleParts = components["schemas"]["RuleParts"];
/** The rules that a new account starts with, each with its version. They are the same for everyone. */
export type StartingRules = components["schemas"]["DefaultRules"];
export type DefaultRule = components["schemas"]["DefaultRule"];
export type NewRule = components["schemas"]["NewRule"];
export type RuleChange = components["schemas"]["RuleChange"];
export type RulePosition = components["schemas"]["RulePosition"];
/** A person, a shop or anything else with an address, that somebody added to the account. */
export type Contact = components["schemas"]["Contact"];
export type NewContact = components["schemas"]["NewContact"];
export type ContactChange = components["schemas"]["ContactChange"];
/** What a search found, the best first. */
export type SearchResults = components["schemas"]["SearchResults"];
/** What to search for: a text, or senders in its filters, or both. */
export type SearchQuery = components["schemas"]["SearchQuery"];
/** A place that a thread can be in. */
export type Place = Pick<components["schemas"]["Place"], "id" | "canMoveTo">;

/** What the app opens with. */
export interface Startup {
  /** Each with its inbox. */
  accounts: Account[];
  places: Place[];
  /** Which starting rules core has now, if it says so. */
  startingVersion: string | undefined;
}

/** This login belongs to nobody who has a jmail account. */
export class NoAccount extends Error {}

/** Core has no such thing, or doesn't say so to this login. */
export class NotThere extends Error {}

/** Core gave no answer, or an error of its own. What it was asked for may have been done. */
export class Unsure extends Error {}

/** Other changes kept getting in the way. Asking again does what is left. */
export class Busy extends Unsure {}

/** Another label of the account has the name. */
export class NameTaken extends Error {}

/** Another rule of the account has the ID. */
export class IdTaken extends Error {}

/** The account has as many labels, rules or contacts as it can. */
export class TooMany extends Error {}

/** Something that is wrong in what core was sent. */
export interface RuleMistake {
  /** Where it is, as a JSON Pointer. */
  at: string;
  /** The code for what is wrong there, if core gave one. There can be new ones. */
  why?: string;
  /** If it is an address that another contact has, the ID of that one. */
  contact?: string;
}

/** Core doesn't take what it was sent. */
export class Wrong extends Error {
  /** What is wrong in it, if core said so. */
  readonly mistakes: RuleMistake[];
  constructor(message?: string, mistakes: RuleMistake[] = []) {
    super(message);
    this.mistakes = mistakes;
  }
}

/** The user has done this as often as they may for now. */
export class Limited extends Error {
  /** When they can again, if core said so. */
  readonly until: Date | undefined;
  constructor(message: string, until?: Date) {
    super(message);
    this.until = until;
  }
}

/** What the app asks core for. */
export interface Core {
  /** The accounts of whoever is logged in, each with its inbox, and the places that there are. */
  startup: () => Promise<Startup>;
  /** A page of a list: a place, `all`, `unread`, `flagged` or the ID of a label. The newest threads, or with `before`, the `next` of a page, older ones. */
  list: (account: string, list: string, before?: string) => Promise<ThreadPage>;
  /** A thread, with what its newest messages say. With `before`, older ones in place of those. */
  thread: (account: string, thread: string, before?: string) => Promise<ReadThread>;
  /** The threads that fit, the best first, or without a text the newest. It is asked once only, as each search costs. */
  search: (account: string, query: SearchQuery) => Promise<SearchResults>;
  /** What one message says. */
  body: (account: string, message: Message) => Promise<Body>;
  /** Links to files of a message, in the same order. There is none for a file that is gone. */
  links: (account: string, message: string, files: string[]) => Promise<(string | undefined)[]>;
  /**
   * Changes up to 100 threads, and gives each as it is then, in the same order. That may not be as asked, or have a
   * `problem`.
   */
  modify: (account: string, changes: ThreadChange[]) => Promise<ModifiedThread[]>;
  /** Marks messages of a thread that came in, and gives the thread as it is then. */
  mark: (account: string, thread: string, messages: string[], read: boolean) => Promise<Thread>;
  /** The labels that people made, with how many threads each is on. */
  labels: (account: string) => Promise<Label[]>;
  createLabel: (account: string, name: string) => Promise<LabelName>;
  renameLabel: (account: string, label: string, name: string) => Promise<LabelName>;
  /** Hides a label everywhere. It can be restored. */
  deleteLabel: (account: string, label: string) => Promise<void>;
  /** Brings a deleted label back on every thread that it was on. */
  restoreLabel: (account: string, label: string) => Promise<LabelName>;
  rules: (account: string) => Promise<AccountRules>;
  /** What a rule can be made of. `lang` is the language of the names, and English is for what core has none for. */
  ruleParts: (lang: string) => Promise<RuleParts>;
  startingRules: () => Promise<StartingRules>;
  /** Adds a rule, and gives it as it is then. */
  createRule: (account: string, rule: NewRule) => Promise<Rule>;
  changeRule: (account: string, rule: string, change: RuleChange) => Promise<Rule>;
  /** Deletes a rule for good, and gives it as it was, or nothing if it was gone already. */
  deleteRule: (account: string, rule: string) => Promise<Rule | undefined>;
  /** All contacts, in the order of their names. */
  contacts: (account: string) => Promise<Contact[]>;
  /** Adds a contact. Without an answer, asking again with the same `key` adds no other. */
  createContact: (account: string, contact: NewContact, key: string) => Promise<Contact>;
  changeContact: (account: string, contact: string, change: ContactChange) => Promise<Contact>;
  /** Deletes a contact for good, and gives it as it was, or nothing if it was gone already. */
  deleteContact: (account: string, contact: string) => Promise<Contact | undefined>;
}

/** How long a text to search for can be. Core counts characters, and `length` counts an emoji as two or more. */
export const LONGEST_SEARCH = 1_000;

const WAIT = 15_000;
/** How many files core gives links to in one call. */
const MOST_LINKS = 50;
/** How many messages it marks in one. */
const MOST_MARKS = 100;

/** For what does no more if it is done twice. `most` is how often it is sent at the most. */
async function twice(send: () => Promise<unknown>, most = 2): Promise<unknown> {
  try {
    return await send();
  } catch (error) {
    if (error instanceof Unsure && most > 1) {
      return twice(send, most - 1);
    }
    throw error;
  }
}

/** The label that core answered with. */
async function labelIn(answer: Promise<unknown>): Promise<LabelName> {
  const label = await answer;
  if (!isLabelName(label)) {
    throw wrong();
  }
  return label;
}

/** The rule that core answered with. */
async function ruleIn(answer: Promise<unknown>): Promise<Rule> {
  const rule = await answer;
  if (!isRule(rule)) {
    throw wrong();
  }
  return rule;
}

/** The contact that core answered with. */
async function contactIn(answer: Promise<unknown>): Promise<Contact> {
  const contact = await answer;
  if (!isContact(contact)) {
    throw wrong();
  }
  return contact;
}

/** What was deleted. It is nothing if it was gone, as it is when the first of two calls did it and its answer was lost. */
async function unlessGone<T>(deleting: Promise<T>): Promise<T | undefined> {
  try {
    return await deleting;
  } catch (error) {
    if (error instanceof NotThere) {
      return undefined;
    }
    throw error;
  }
}

export function openCore(api: string, token: Login["token"], get: typeof fetch): Core {
  /** Asks once more if core refuses the token, with a new one. With a `body` it is a POST, unless `method` says more. */
  async function ask(
    path: string,
    body?: unknown,
    more: Record<string, string> = {},
    method = body === undefined ? undefined : "POST",
  ): Promise<unknown> {
    const send = (access: string) =>
      get(`${api}/v1/${path}`, {
        ...(method !== undefined && { method }),
        ...(body !== undefined && { body: JSON.stringify(body) }),
        headers: {
          Authorization: `Bearer ${access}`,
          ...(body !== undefined && { "Content-Type": "application/json" }),
          ...more,
        },
        signal: AbortSignal.timeout(WAIT),
      }).catch(unsure);
    const access = await token();
    let response = await send(access);
    if (response.status === 401) {
      response = await send(await token(access));
    }
    if (response.status === 403) {
      throw new NoAccount();
    }
    // An address that somebody typed can have an ID that core calls wrong, with a 400. For what changes something, that
    // is a fault in what the app sent.
    if (response.status === 404 || (response.status === 400 && method === undefined)) {
      throw new NotThere(`core gave a ${response.status}`);
    }
    if (response.status === 400) {
      throw new Wrong("core gave a 400", (await refusal(response)).mistakes);
    }
    if (response.status === 409) {
      throw await conflict(response);
    }
    if (response.status === 429) {
      throw await tooOften(response);
    }
    if (response.status >= 500) {
      throw new Unsure(`core gave a ${response.status}`);
    }
    if (!response.ok) {
      throw new Error(`core gave a ${response.status}`);
    }
    return response.status === 204 ? undefined : response.json().catch(unsure);
  }

  /** For a POST that changes something. The key lets it be sent twice, and done once. */
  function askOnce(
    path: string,
    body: unknown,
    most?: number,
    key: string = crypto.randomUUID(),
  ): Promise<unknown> {
    return twice(() => ask(path, body, { "Idempotency-Key": key }), most);
  }

  const opened: Core = {
    startup: async () => {
      const { accounts, places, defaultRules } = fields(await ask("startup"));
      const { version } = fields(defaultRules);
      if (!isListOf(accounts, isAccount) || !isListOf(places, isPlace)) {
        throw wrong();
      }
      if (accounts.length === 0) {
        throw new NoAccount();
      }
      return { accounts, places, startingVersion: isText(version) ? version : undefined };
    },
    list: async (account, list, before) => {
      const page = await ask(`accounts/${account}/threads?list=${list}${from(before)}`);
      if (!isPage(page)) {
        throw wrong();
      }
      return page;
    },
    thread: async (account, thread, before) => {
      const read = await ask(`accounts/${account}/threads/${thread}?content=auto${from(before)}`);
      if (!isReadThread(read)) {
        throw wrong();
      }
      return read;
    },
    search: async (account, query) => {
      const found = await ask(`accounts/${account}/search`, query);
      if (!isSearchResults(found)) {
        throw wrong();
      }
      return found;
    },
    body: async (account, { id, content }) => {
      const body = await ask(`accounts/${account}/messages/${id}/content/${content.version}`);
      if (!isBody(body)) {
        throw wrong();
      }
      return body;
    },
    links: async (account, message, files) => {
      const calls: Promise<(string | undefined)[]>[] = [];
      for (let start = 0; start < files.length; start += MOST_LINKS) {
        calls.push(some(account, message, files.slice(start, start + MOST_LINKS)));
      }
      return (await Promise.all(calls)).flat();
    },
    modify: async (account, changes) => {
      const { threads } = fields(
        await askOnce(
          `accounts/${account}/threads:modify`,
          { threads: changes },
          // Core saves many threads in several steps, and each time it is asked it does more of them.
          changes.length > 1 ? 3 : 2,
        ),
      );
      if (
        !isListOf(threads, isModifiedThread) ||
        threads.length !== changes.length ||
        threads.some(({ id }, place) => id !== changes[place]?.id)
      ) {
        throw wrong();
      }
      return threads;
    },
    mark: async (account, thread, messages, read) => {
      const first = messages.slice(0, MOST_MARKS);
      const wanted: MessagesChange = { thread, messages: first, read };
      const { thread: now } = fields(await askOnce(`accounts/${account}/messages:modify`, wanted));
      if (!isThread(now) || now.id !== thread) {
        throw wrong();
      }
      const rest = messages.slice(MOST_MARKS);
      return rest.length > 0 ? opened.mark(account, thread, rest, read) : now;
    },
    labels: async (account) => {
      const { labels } = fields(await ask(`accounts/${account}/labels`));
      if (!isListOf(labels, isLabel)) {
        throw wrong();
      }
      return labels;
    },
    createLabel: (account, name) => labelIn(askOnce(`accounts/${account}/labels`, { name })),
    renameLabel: (account, label, name) =>
      labelIn(twice(() => ask(`accounts/${account}/labels/${label}`, { name }, {}, "PATCH"))),
    deleteLabel: async (account, label) => {
      await twice(() => ask(`accounts/${account}/labels/${label}`, undefined, {}, "DELETE"));
    },
    restoreLabel: (account, label) =>
      labelIn(twice(() => ask(`accounts/${account}/labels:restore`, { id: label }))),
    rules: async (account) => {
      const all = await ask(`accounts/${account}/rules`);
      if (!isAccountRules(all)) {
        throw wrong();
      }
      return all;
    },
    ruleParts: async (lang) => {
      const parts = await ask(`rule-parts?lang=${encodeURIComponent(lang)}`);
      if (!isRuleParts(parts)) {
        throw wrong();
      }
      return parts;
    },
    startingRules: async () => {
      const all = await ask("default-rules");
      if (!isStartingRules(all)) {
        throw wrong();
      }
      return all;
    },
    createRule: (account, rule) => ruleIn(askOnce(`accounts/${account}/rules`, rule)),
    changeRule: (account, rule, change) =>
      ruleIn(twice(() => ask(`accounts/${account}/rules/${rule}`, change, {}, "PATCH"))),
    deleteRule: (account, rule) =>
      unlessGone(
        ruleIn(twice(() => ask(`accounts/${account}/rules/${rule}`, undefined, {}, "DELETE"))),
      ),
    contacts: async (account) => {
      const { contacts } = fields(await ask(`accounts/${account}/contacts`));
      if (!isListOf(contacts, isContact)) {
        throw wrong();
      }
      return contacts;
    },
    createContact: (account, contact, key) =>
      contactIn(askOnce(`accounts/${account}/contacts`, contact, 2, key)),
    changeContact: (account, contact, change) =>
      contactIn(twice(() => ask(`accounts/${account}/contacts/${contact}`, change, {}, "PATCH"))),
    deleteContact: (account, contact) =>
      unlessGone(
        contactIn(
          twice(() => ask(`accounts/${account}/contacts/${contact}`, undefined, {}, "DELETE")),
        ),
      ),
  };
  return opened;

  async function some(account: string, message: string, wanted: string[]) {
    const { files } = fields(
      await ask(`accounts/${account}/files:link`, {
        files: wanted.map((file) => ({ message, file })),
      }),
    );
    if (!isListOf(files, isLink) || files.length !== wanted.length) {
      throw wrong();
    }
    if (files.some((one, place) => one.message !== message || one.file !== wanted[place])) {
      throw wrong();
    }
    return files.map(({ url }) => url);
  }
}

const from = (before: string | undefined) =>
  before === undefined ? "" : `&before=${encodeURIComponent(before)}`;

function unsure(cause: unknown): never {
  throw new Unsure("core gave no answer", { cause });
}

/** Why core refused something, and where in it that is. */
async function refusal(response: Response): Promise<{ kind: unknown; mistakes: RuleMistake[] }> {
  const { kind, fields: all } = fields(fields(await response.json().catch(() => null))["error"]);
  const mistakes = (Array.isArray(all) ? all : []).flatMap((one): RuleMistake[] => {
    const { name, why, contact } = fields(one);
    return isText(name)
      ? [{ at: name, ...(isText(why) && { why }), ...(isText(contact) && { contact }) }]
      : [];
  });
  return { kind, mistakes };
}

/** What a 409 means. If core doesn't say, asking again may not help. */
async function conflict(response: Response): Promise<Error> {
  const { kind, mistakes } = await refusal(response);
  const says = "core gave a 409";
  if (kind === "overQuota") {
    return new TooMany(says);
  }
  if (mistakes.some(({ contact }) => contact !== undefined)) {
    return new Wrong(says, mistakes);
  }
  if (kind === "conflict" && mistakes.some(({ at }) => at === "/id")) {
    return new IdTaken(says);
  }
  if (kind !== "conflict" || mistakes.length > 0) {
    return mistakes.some(({ at }) => at === "/name") ? new NameTaken(says) : new Error(says);
  }
  return new Busy(says);
}

/** What a 429 means. AWS gives one too, if the whole API has too many requests, and that isn't the user's own limit. */
async function tooOften(response: Response): Promise<Error> {
  const says = "core gave a 429";
  if ((await refusal(response)).kind !== "rateLimited") {
    return new Error(says);
  }
  const seconds = Number.parseInt(response.headers.get("Retry-After") ?? "", 10);
  return new Limited(says, seconds > 0 ? new Date(Date.now() + seconds * 1_000) : undefined);
}

function wrong(): Error {
  return new Error("core's answer isn't as its document says");
}

// These look only at what the app shows, so that a wrong answer is an error here, and not a page
// that breaks.

function isAccount(value: unknown): value is Account {
  const { id, name, timeZone, dayStartsAt, counts, inbox, labels, liveChannel } = fields(value);
  return (
    typeof id === "string" &&
    typeof name === "string" &&
    typeof liveChannel === "string" &&
    liveChannel !== "" &&
    isText(timeZone) &&
    typeof dayStartsAt === "number" &&
    isListOf(counts, isCount) &&
    isListOf(labels, isLabelName) &&
    isPage(inbox)
  );
}

function isLabelName(value: unknown): value is LabelName {
  const { id, name } = fields(value);
  return isText(id) && isText(name);
}

function isLabel(value: unknown): value is Label {
  const { total, unread } = fields(value);
  return isLabelName(value) && typeof total === "number" && typeof unread === "number";
}

function isContact(value: unknown): value is Contact {
  const { id, name, addresses, labels } = fields(value);
  return (
    isText(id) &&
    isMaybeText(name) &&
    isListOf(labels, isText) &&
    isListOf(addresses, (one): one is Contact["addresses"][number] => {
      const { kind, value: address } = fields(one);
      return isText(kind) && isText(address);
    })
  );
}

function isAccountRules(value: unknown): value is AccountRules {
  const { lists, afterEverything } = fields(value);
  return isListOf(lists, isRuleList) && isListOf(afterEverything, isRule);
}

function isRuleList(value: unknown): value is AccountRules["lists"][number] {
  const { when, rules } = fields(value);
  return isText(when) && isListOf(rules, isRule);
}

/** What is in a step isn't looked at, as rules.ts says so of one that it doesn't know. */
function isRule(value: unknown): value is Rule {
  const { id, when, name, description, enabled, problem, from: source, steps } = fields(value);
  return (
    isText(id) &&
    isText(when) &&
    isText(name) &&
    isMaybeText(description) &&
    typeof enabled === "boolean" &&
    isMaybeText(problem) &&
    (source === undefined || isSource(source)) &&
    Array.isArray(steps)
  );
}

function isSource(value: unknown): value is NonNullable<Rule["from"]> {
  const { id, rev, edited } = fields(value);
  return isText(id) && typeof rev === "number" && typeof edited === "boolean";
}

function isStartingRules(value: unknown): value is StartingRules {
  const { version, lists } = fields(value);
  return (
    isText(version) &&
    isListOf(lists, (one): one is StartingRules["lists"][number] => {
      const { when, rules } = fields(one);
      return isText(when) && isListOf(rules, isDefaultRule);
    })
  );
}

function isDefaultRule(value: unknown): value is DefaultRule {
  const { id, rev, when, name, description, steps } = fields(value);
  return (
    [id, when, name].every(isText) &&
    typeof rev === "number" &&
    isMaybeText(description) &&
    Array.isArray(steps)
  );
}

/** Only what the app uses of it is looked at. */
function isRuleParts(value: unknown): value is RuleParts {
  const { trigger, steps, events, modules, actions, comparisons, kinds, limits } = fields(value);
  return (
    isNamed(trigger) &&
    [steps, events, modules, actions, comparisons].every((all) => isListOf(all, isNamed)) &&
    isListOf(events, isEvent) &&
    [modules, actions].every((all) => isListOf(all, isPart)) &&
    isListOf(kinds, isKind) &&
    isListOf(comparisons, hasTakesValues) &&
    ["steps", "values", "text"].every((one) => typeof fields(limits)[one] === "number")
  );
}

const hasTakesValues = (value: unknown): value is object =>
  typeof fields(value)["takesValues"] === "boolean";

function isEvent(value: unknown): value is object {
  const { gives, modules, actions } = fields(value);
  return isListOf(gives, isSort) && isListOf(modules, isText) && isListOf(actions, isText);
}

function isNamed(value: unknown): value is { id: string; name: string } {
  const { id, name } = fields(value);
  return isText(id) && isText(name);
}

/** A module or an action. */
function isPart(value: unknown): value is RuleParts["modules"][number] {
  const { takes, gives, takesOwn, givesOwn } = fields(value);
  const { kind, most, notNamed } = fields(takesOwn);
  return (
    isListOf(takes, isSort) &&
    isListOf(gives, isSort) &&
    (takesOwn === undefined ||
      (isText(kind) && typeof most === "number" && isListOf(notNamed, isText))) &&
    isMaybeText(givesOwn)
  );
}

/** An argument, or a value that a step gives. */
function isSort(value: unknown): value is RuleParts["modules"][number]["takes"][number] {
  const { key, name, kind, values } = fields(value);
  return (
    isText(key) &&
    isText(name) &&
    isText(kind) &&
    (values === undefined || isListOf(values, isChoice))
  );
}

function isChoice(value: unknown): value is { value: string; name: string } {
  const { value: text, name } = fields(value);
  return isText(text) && isText(name);
}

function isKind(value: unknown): value is RuleParts["kinds"][number] {
  const { kind, listOf, written, compare, refs } = fields(value);
  const { ids, of, yes, no } = fields(written);
  return (
    isText(kind) &&
    [listOf, of, yes, no].every(isMaybeText) &&
    isListOf(compare, isText) &&
    isListOf(refs, isText) &&
    (ids === undefined || isListOf(ids, isNamed))
  );
}

function isCount(value: unknown): value is Account["counts"][number] {
  const { list, total, unread } = fields(value);
  return isText(list) && typeof total === "number" && typeof unread === "number";
}

function isPlace(value: unknown): value is Place {
  const { id, canMoveTo } = fields(value);
  return isText(id) && typeof canMoveTo === "boolean";
}

function isPage(value: unknown): value is ThreadPage {
  const { threads, more, next } = fields(value);
  return isListOf(threads, isThread) && typeof more === "boolean" && isMaybeText(next);
}

function isThread(value: unknown): value is Thread {
  const { id, subject, people, preview, unread, lastAt, count, arrived, place, labels, timer } =
    fields(value);
  return (
    typeof id === "string" &&
    typeof subject === "string" &&
    typeof preview === "string" &&
    typeof unread === "boolean" &&
    isTime(lastAt) &&
    typeof count === "number" &&
    typeof arrived === "number" &&
    typeof place === "string" &&
    (timer === undefined || isTimer(timer)) &&
    isListOf(labels, isOn) &&
    isListOf(people, isPerson)
  );
}

/** What is in its values is for the rules, and the app only gives it back. */
function isTimer(value: unknown): value is Thread["timer"] {
  const { at, values } = fields(value);
  return isTime(at) && typeof values === "object" && values !== null;
}

function isSearchResults(value: unknown): value is SearchResults {
  const { results, searchedByMeaning, completeBackTo, incomplete } = fields(value);
  return (
    isListOf(results, isResult) &&
    typeof searchedByMeaning === "boolean" &&
    (completeBackTo === undefined || isTime(completeBackTo)) &&
    (incomplete === undefined || typeof incomplete === "boolean")
  );
}

function isResult(value: unknown): value is SearchResults["results"][number] {
  const { thread, messages, foundBy } = fields(value);
  return isThread(thread) && isListOf(messages, isText) && isListOf(foundBy, isText);
}

/** A label that is on a thread. */
function isOn(value: unknown): value is Thread["labels"][number] {
  return isText(fields(value)["id"]);
}

/** It has the thread, unless there is none. */
function isModifiedThread(value: unknown): value is ModifiedThread {
  const { id, thread, problem } = fields(value);
  return (
    isText(id) &&
    isMaybeText(problem) &&
    (thread === undefined ? problem !== undefined : isThread(thread) && thread.id === id)
  );
}

function isPerson(value: unknown): value is Person {
  const { value: address, name } = fields(value);
  return typeof address === "string" && isMaybeText(name);
}

function isReadThread(value: unknown): value is ReadThread {
  const { thread, messages, more, next } = fields(value);
  return (
    isThread(thread) &&
    isListOf(messages, isMessage) &&
    typeof more === "boolean" &&
    isMaybeText(next)
  );
}

function isMessage(value: unknown): value is Message {
  const message = fields(value);
  const { version, body } = fields(message["content"]);
  return (
    typeof message["id"] === "string" &&
    (message["direction"] === "in" || message["direction"] === "out") &&
    isTime(message["sortAt"]) &&
    isListOf(message["participants"], isParticipant) &&
    typeof message["participantCount"] === "number" &&
    isListOf(message["deliveredTo"], isText) &&
    typeof message["read"] === "boolean" &&
    isText(message["senderVerified"]) &&
    typeof message["suspect"] === "boolean" &&
    typeof message["truncated"] === "boolean" &&
    typeof message["lossy"] === "boolean" &&
    isListOf(message["files"], isFile) &&
    typeof message["fileCount"] === "number" &&
    typeof version === "string" &&
    (body === undefined || isBody(body))
  );
}

function isParticipant(value: unknown): value is Message["participants"][number] {
  return isText(fields(value)["role"]) && isPerson(value);
}

function isFile(value: unknown): value is Message["files"][number] {
  const { id, role, mediaType, name, size } = fields(value);
  return (
    isText(id) &&
    isText(role) &&
    isText(mediaType) &&
    isMaybeText(name) &&
    typeof size === "number" &&
    size >= 0
  );
}

function isLink(value: unknown): value is components["schemas"]["FileLink"] {
  const { message, file, url, problem } = fields(value);
  return (
    isText(message) && isText(file) && (url === undefined ? isText(problem) : isSafeAddress(url))
  );
}

/** The host becomes part of a frame's limits, where a "*" or a ";" would say something else. */
function isSafeAddress(value: unknown): value is string {
  const url = isText(value) ? URL.parse(value) : null;
  return url?.protocol === "https:" && /^[a-z0-9.-]+$/.test(url.hostname);
}

function isBody(value: unknown): value is Body {
  const { text, html } = fields(value);
  return isText(text) && isMaybeText(html);
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function isMaybeText(value: unknown): value is string | undefined {
  return value === undefined || isText(value);
}

function isTime(value: unknown): value is string {
  return isText(value) && !Number.isNaN(Date.parse(value));
}

function isListOf<T>(value: unknown, isOne: (one: unknown) => one is T): value is T[] {
  return Array.isArray(value) && value.every(isOne);
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}
