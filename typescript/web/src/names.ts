import type { Person } from "./core";

const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** Says whether there is anything to see in a text. It can be only spaces and hidden characters. */
export function visible(text: string): boolean {
  return VISIBLE.test(text);
}

/** The name that came with somebody's address, or the address. Anybody can give any name. */
export function shownName({ name, value }: Person): string {
  return name !== undefined && visible(name) ? name.trim() : value;
}

/** The first letter, digit or emoji of a name, whole, with its accents. */
export function initial(name: string): string {
  for (const { segment } of new Intl.Segmenter().segment(name)) {
    if (/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(segment)) {
      return segment.toLocaleUpperCase();
    }
  }
  return "?";
}

/** Which of the theme's 8 colours for people a name has. */
export function hue(name: string): number {
  let sum = 7;
  for (const letter of name) {
    sum = (sum * 285 + (letter.codePointAt(0) ?? 0)) % 9973;
  }
  return sum % 8;
}
