import type { Thread } from "./core";

/**
 * The kinds of sender whose threads fold together. A rule can change the kind, so who folds is up to the user's rules. An
 * unknown sender may be a person, so nothing personal is folded away.
 */
const KINDS: ReadonlySet<string> = new Set(["bulk", "organisation"]);

/**
 * Whom a thread folds with: the address of the only one who wrote in it, or nothing if it stays on its own. It goes by the
 * address, as anybody can give any name. Mail systems don't tell capitals from small letters in one, so neither does this.
 */
export function foldsWith({ people, senderKind }: Thread): string | undefined {
  const [one, ...others] = new Set(
    people.map(({ kind, value }) => `${kind}:${value.toLowerCase()}`),
  );
  return KINDS.has(senderKind) && others.length === 0 ? one : undefined;
}

/**
 * Puts together what is of one sender, where the first of it is. The order stays otherwise. `threadOf` gives nothing for
 * what isn't known yet, and that stays on its own.
 */
export function foldTogether<T>(all: T[], threadOf: (one: T) => Thread | undefined): T[][] {
  const bySender = new Map<string, T[]>();
  const cards: T[][] = [];
  for (const one of all) {
    const thread = threadOf(one);
    const sender = thread && foldsWith(thread);
    const card = sender === undefined ? undefined : bySender.get(sender);
    if (card) {
      card.push(one);
    } else {
      const made = [one];
      cards.push(made);
      if (sender !== undefined) {
        bySender.set(sender, made);
      }
    }
  }
  return cards;
}
