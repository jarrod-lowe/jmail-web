import {
  Busy,
  type Contact,
  type ContactChange,
  type Core,
  type NewContact,
  NotThere,
  type Person,
  TooMany,
  Unsure,
  Wrong,
} from "./core";
import { fold, type OwnLabel, tidy } from "./labels";
import { shownName, visible } from "./names";

/** How many addresses and labels core lets a contact have. Deleted labels count too. */
export const MOST_ADDRESSES = 10;
export const MOST_LABELS = 9;
/** How many characters a name can have. */
const LONGEST = 100;

/** The label that a new account has for whoever is blocked. */
export const BLOCKED = "lb_blocked2222222222222222222";

/**
 * The label that says who is blocked, if the account has it. Only its ID counts, as the user can call it anything. This is
 * the one place that decides which it is, as users are to choose another one later.
 */
export const blockedLabel = (labels: OwnLabel[]) => labels.find(({ id }) => id === BLOCKED);

/** A contact to change, or one to add, which has no ID yet. */
export type Draft = Omit<Contact, "id"> & Partial<Pick<Contact, "id">>;
export const NOBODY: Draft = { addresses: [], labels: [] };

/** The contacts of an account, as the user sees them. */
export type ContactsSeen =
  | { state: "loading" }
  | { state: "failed" }
  /** `isOld` says that they couldn't be got again. */
  | { state: "shown"; contacts: Contact[]; isOld: boolean };

/** How many domains above its own core looks at for an address. */
const MOST_ABOVE = 10;

/** What a contact has for everyone at the domain of an address. Core keeps addresses in lower case, and gives them so. */
export function domainOf(address: string): string | undefined {
  const domain = address.slice(address.lastIndexOf("@"));
  // That of a machine isn't a domain.
  return /^@(\[|[\d.]+$)/.test(domain) ? undefined : domain;
}

/** What a contact can have for an address to be its own, the closest first, as core goes by it. */
function matchesOf(address: string): string[] {
  const parts = domainOf(address)?.slice(1).split(".") ?? [];
  const domains = parts.map((_part, nth) => `@${parts.slice(nth).join(".")}`);
  // Of very many, core looks only at the shortest.
  return [
    address,
    ...domains.filter((_one, nth) => nth === 0 || domains.length - nth <= MOST_ABOVE),
  ];
}

const withAddress = (all: Contact[], address: string) =>
  all.find(({ addresses }) => addresses.some(({ value }) => value === address));

/** The contact that an address belongs to. Only the closest match counts, so a person's own contact goes before their domain's. */
export const contactOf = (address: string, all: Contact[]): Contact | undefined =>
  matchesOf(address)
    .map((one) => withAddress(all, one))
    .find((one) => one !== undefined);

/** What a contact has that an address belongs to it by: the address, or a domain. */
export const matchIn = ({ addresses }: Contact, address: string): string | undefined =>
  matchesOf(address).find((one) => addresses.some(({ value }) => value === one));

/** A contact to add for somebody, with the name that came with their address. */
export function draftFor({ name = "", value }: Person): Draft {
  // Core takes no control characters in a name, and a mail can have them.
  const plain = visible(name) ? tidy(name.replace(/\p{Cc}/gu, " ")) : "";
  const called = Array.from(plain).slice(0, LONGEST).join("").trim();
  return {
    ...(called !== "" && { name: called }),
    addresses: [{ kind: "email", value }],
    labels: [],
  };
}

/**
 * The contacts that get a label for it to count for a sender, or for everyone at their domain, and that don't have it. One
 * without an ID is to be added. The sender's own contact goes before that of their domain, so it gets the label too.
 */
export function toBlock(
  sender: Person,
  isEveryone: boolean,
  all: Contact[],
  label: string,
): Draft[] {
  const own = withAddress(all, sender.value);
  const domain = isEveryone ? domainOf(sender.value) : undefined;
  const wanted: (Draft | undefined)[] =
    domain === undefined
      ? [own ?? draftFor(sender)]
      : [own, withAddress(all, domain) ?? draftFor({ kind: "email", value: domain })];
  return [...new Set(wanted)].filter(
    (one): one is Draft => one !== undefined && !one.labels.includes(label),
  );
}

/** What is wrong with a contact that the user wrote, by the field that it is in, or `all` if it is in none. */
export type Mistakes = Partial<Record<"name" | "addresses" | "labels" | "all", string>>;

/** What core made of it. There is no contact if it was gone already. */
export type Answer = { contact: Contact | undefined } | { mistakes: Mistakes };

/** An address as the app shows it. That of a whole domain is for everyone there. */
export const addressName = (value: string) =>
  value.startsWith("@") ? `Everyone at ${value.slice(1)}` : value;

/** The same in the middle of a sentence. */
export const inWords = (value: string) =>
  value.startsWith("@") ? `everyone at ${value.slice(1)}` : value;

/** What a contact is called. Without a name that is its first address. */
export function titleOf({ name, addresses }: Pick<Draft, "name" | "addresses">): string {
  const value = addressName(addresses[0]?.value ?? "");
  return shownName({ kind: "email", value, ...(name !== undefined && { name }) });
}

const values = (all: Contact["addresses"]) => JSON.stringify(all.map(({ value }) => value));

/** What to call a contact in the middle of a sentence. */
export const nameIn = (one: Pick<Draft, "name" | "addresses">) =>
  one.name === undefined && one.addresses[0]?.value.startsWith("@")
    ? inWords(one.addresses[0].value)
    : `“${titleOf(one)}”`;

/** What the user changed in a contact, or nothing. */
export function changesIn(was: Draft, now: NewContact): ContactChange | undefined {
  const { name = "", addresses, labels = [] } = now;
  const change: ContactChange = {
    ...(name !== (was.name ?? "") && { name }),
    ...(values(addresses) !== values(was.addresses) && { addresses }),
    ...((labels.length !== was.labels.length || labels.some((id) => !was.labels.includes(id))) && {
      labels,
    }),
  };
  return Object.keys(change).length > 0 ? change : undefined;
}

/** What core would refuse for certain. Whether an address is right is for core to say. */
export function mistakesIn({ name = "", addresses }: NewContact): Mistakes {
  const wrong = addresses.length === 0 ? "A contact needs at least one address." : undefined;
  const many =
    addresses.length > MOST_ADDRESSES
      ? `A contact can have up to ${MOST_ADDRESSES} addresses. Remove one first.`
      : undefined;
  const why = wrong ?? many ?? addresses.map(({ value }) => addressProblem(value)).find(Boolean);
  return {
    // As core counts, and not as the browser does: an emoji is one.
    ...(Array.from(tidy(name)).length > LONGEST && {
      name: `A name can have up to ${LONGEST} characters.`,
    }),
    ...(why !== undefined && { addresses: why }),
  };
}

export const addressProblem = (value: string) =>
  value.includes("@")
    ? undefined
    : "An address has an @ in it. For everyone at a domain, type @shop.example.";

/** The contacts of each account. Each change waits for core, and gives the contact as it is then, or what is wrong. */
export interface Contacts {
  /** Gets the contacts of an account. */
  load: (account: string) => Promise<void>;
  of: (account: string) => ContactsSeen;
  create: (account: string, wanted: NewContact) => Promise<Answer>;
  change: (account: string, id: string, change: ContactChange) => Promise<Answer>;
  /** Deletes a contact, which doesn't show from now on. */
  remove: (account: string, id: string) => Promise<Answer>;
  /** Adds a contact again that was deleted, unless that never happened. */
  putBack: (account: string, was: Contact) => Promise<Answer>;
  clear: () => void;
}

/**
 * All that goes to core about the contacts of an account goes one after the other, so what core answers is never older than
 * what is known already. `redraw` is called at each change, and `failed` with each error, as the login may have ended.
 */
export function openContacts(
  coreNow: () => Core | undefined,
  redraw: () => void,
  failed: (error: unknown) => void,
): Contacts {
  const known = new Map<string, Contact[]>();
  const queues = new Map<string, Promise<unknown>>();
  /** What is to get the contacts of an account, and hasn't begun. */
  const next = new Map<string, Promise<void>>();
  /** Those that couldn't be got the last time. */
  const old = new Set<string>();
  /** The IDs of those that are being deleted. */
  const leaving = new Set<string>();
  /** The keys of contacts that core may have made without an answer, by their account and all that is in them. */
  const keys = new Map<string, string>();
  /** Another login has nothing to do with what was asked before it. */
  let login = {};

  function core(): Core {
    const one = coreNow();
    if (!one) {
      throw new Unsure("there is no login");
    }
    return one;
  }

  function enqueue<T>(account: string, work: () => Promise<T>): Promise<T> {
    const mine = (queues.get(account) ?? Promise.resolve()).then(work);
    queues.set(
      account,
      mine.catch(() => undefined),
    );
    return mine;
  }

  async function get(account: string, mine: object): Promise<void> {
    try {
      const all = await core().contacts(account);
      if (mine === login) {
        known.set(account, all);
        old.delete(account);
      }
    } catch (error) {
      if (mine === login) {
        old.add(account);
        failed(error);
      }
    }
  }

  function load(account: string): Promise<void> {
    const waits = next.get(account);
    if (waits) {
      return waits;
    }
    const mine = login;
    const getting = enqueue(account, async () => {
      if (mine === login) {
        // What changes from now on may not be in the answer, so that needs another.
        next.delete(account);
        await get(account, mine);
        redraw();
      }
    });
    next.set(account, getting);
    // It says again that it is loading, if it had failed.
    old.delete(account);
    redraw();
    return getting;
  }

  const find = (account: string, id: string | undefined) =>
    known.get(account)?.find((one) => one.id === id);

  /** Keeps what core says of one contact, where core would have it in the list. */
  function keep(account: string, id: string, now: Contact | undefined): void {
    const rest = (known.get(account) ?? []).filter((one) => one.id !== id);
    if (now) {
      const place = rest.findIndex((one) => orderOf(one) > orderOf(now));
      rest.splice(place < 0 ? rest.length : place, 0, now);
    }
    known.set(account, rest);
  }

  /**
   * Changes something. `isDone` says whether it happened all the same, from what core has after an error, and `isLast` that
   * the contact is gone then.
   */
  function change(
    account: string,
    sent: Pick<ContactChange, "addresses">,
    send: (to: Core) => Promise<Contact | undefined>,
    {
      id,
      isDone,
      isLast = false,
    }: { id?: string; isDone?: (error: unknown) => boolean; isLast?: boolean } = {},
  ): Promise<Answer> {
    const mine = login;
    return enqueue(account, async (): Promise<Answer> => {
      if (mine !== login) {
        return { mistakes: {} };
      }
      try {
        const contact = await send(core());
        if (mine === login && known.has(account)) {
          keep(account, contact?.id ?? id ?? "", isLast ? undefined : contact);
        }
        return { contact };
      } catch (error) {
        if (mine !== login) {
          return { mistakes: {} };
        }
        failed(error);
        const isKnown =
          error instanceof Wrong &&
          error.mistakes.every(({ contact }) => contact === undefined || find(account, contact));
        if (!isKnown) {
          // What is there now says which contact has an address, and whether it was done all the same.
          await get(account, mine);
        }
        return isDone?.(error)
          ? { contact: id === undefined ? undefined : find(account, id) }
          : { mistakes: saysWrong(error, sent, (one) => find(account, one)) };
      } finally {
        if (id !== undefined) {
          leaving.delete(id);
        }
        redraw();
      }
    });
  }

  async function createWith(to: Core, account: string, wanted: NewContact): Promise<Contact> {
    const what = JSON.stringify([account, wanted]);
    const key = keys.get(what) ?? crypto.randomUUID();
    keys.set(what, key);
    try {
      const made = await to.createContact(account, wanted, key);
      keys.delete(what);
      return made;
    } catch (error) {
      if (!(error instanceof Unsure)) {
        keys.delete(what);
      }
      throw error;
    }
  }

  return {
    load,
    of: (account) => {
      const all = known.get(account);
      const isOld = old.has(account);
      if (all) {
        return { state: "shown", contacts: all.filter(({ id }) => !leaving.has(id)), isOld };
      }
      return { state: isOld ? "failed" : "loading" };
    },
    create: (account, wanted) => change(account, wanted, (to) => createWith(to, account, wanted)),
    change: (account, id, wanted) =>
      change(account, wanted, (to) => to.changeContact(account, id, wanted)),
    remove: (account, id) => {
      leaving.add(id);
      redraw();
      return change(account, {}, (to) => to.deleteContact(account, id), {
        id,
        isLast: true,
        isDone: () => !old.has(account) && !find(account, id),
      });
    },
    putBack: (account, { id, name, addresses, labels }) => {
      const was: NewContact = { ...(name !== undefined && { name }), addresses, labels };
      return change(account, was, (to) => createWith(to, account, was), {
        id,
        // It has its address itself, so it never went.
        isDone: (error) =>
          error instanceof Wrong && error.mistakes.some(({ contact }) => contact === id),
      });
    },
    clear: () => {
      login = {};
      for (const all of [known, queues, next, old, leaving, keys]) {
        all.clear();
      }
    },
  };
}

/** By what core puts contacts in order. */
const orderOf = ({ name, addresses }: Contact) => fold(name ?? addresses[0]?.value ?? "");

/** What core found wrong, in words. `sent` is what it was sent. */
function saysWrong(
  error: unknown,
  { addresses = [] }: Pick<ContactChange, "addresses">,
  find: (id: string) => Contact | undefined,
): Mistakes {
  if (error instanceof Wrong && error.mistakes.length > 0) {
    const mistakes: Mistakes = {};
    for (const { at, why, contact } of error.mistakes) {
      const [, field, nth] = at.split("/");
      const value = inWords(addresses[Number(nth)]?.value ?? "");
      if (field === "addresses" && value !== "") {
        const by = contact === undefined ? undefined : find(contact);
        mistakes.addresses ??=
          contact !== undefined
            ? `${by?.name === undefined ? "Another contact" : `“${by.name}”`} has ${value} already.`
            : why === "repeated"
              ? `This contact has ${value} twice.`
              : `jmail can’t use the address ${value}.`;
      } else if (field === "name") {
        mistakes.name = "jmail can’t use that name.";
      } else if (field === "labels") {
        mistakes.labels = "One of those labels isn’t there any more.";
      } else {
        mistakes.all = "jmail can’t use this contact as it is.";
      }
    }
    return mistakes;
  }
  if (error instanceof Wrong) {
    return { all: "jmail can’t use this contact as it is." };
  }
  if (error instanceof NotThere) {
    return { all: "That contact isn’t there any more." };
  }
  if (error instanceof TooMany) {
    return { all: "You have as many contacts as jmail can keep, or as many addresses in them." };
  }
  return {
    all:
      error instanceof Unsure && !(error instanceof Busy)
        ? "Couldn’t reach jmail. Try again."
        : "Something went wrong. Try again.",
  };
}
