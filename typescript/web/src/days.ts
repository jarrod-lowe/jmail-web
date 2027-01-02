import {
  fromDate,
  parseDate,
  Time,
  toCalendarDate,
  toCalendarDateTime,
  toZoned,
} from "@internationalized/date";

/** Days as an account has them. Each is written as `2027-01-08`, so they sort as text. */

/** Where an account is, and the hour there at which a day starts. */
export interface Zone {
  timeZone: string;
  dayStartsAt: number;
}

/** A thread that may have a time at which something is to happen to it. */
type Timed = { timer?: { at: string } };

/** How far ahead core takes a timer. */
const MOST_DAYS = 400;
const MOST = MOST_DAYS * 86_400_000;
/** How many days are offered as buttons. Today is beside them, so that they make two weeks. */
const OFFERED = 13;

/** The moment at which a day starts, in UTC. If the clocks skip that hour, it is the one after. */
export const momentOf = (day: string, { timeZone, dayStartsAt }: Zone): string =>
  toZoned(toCalendarDateTime(parseDate(day), new Time(dayStartsAt)), timeZone).toAbsoluteString();

/** The day that a moment is on. */
export const dayOf = (at: string | Date, { timeZone }: Zone): string =>
  toCalendarDate(fromDate(new Date(at), timeZone)).toString();

/** The days to offer, from tomorrow. */
export function nextDays(now: Date, zone: Zone): string[] {
  const today = parseDate(dayOf(now, zone));
  return Array.from({ length: OFFERED }, (_, nth) => today.add({ days: nth + 1 }).toString());
}

/** The last day that core takes. */
export function lastDay(now: Date, zone: Zone): string {
  const day = parseDate(dayOf(now, zone)).add({ days: MOST_DAYS });
  const isTooFar = Date.parse(momentOf(day.toString(), zone)) - now.getTime() > MOST;
  return (isTooFar ? day.subtract({ days: 1 }) : day).toString();
}

/** Why nothing can be put off until a day, if so. `day` is as the browser's field gives it, which doesn't keep to limits. */
export function dayProblem(
  day: string,
  now: Date,
  zone: Zone,
  language?: string,
): string | undefined {
  if (day === "") {
    return "Choose a day first.";
  }
  const last = lastDay(now, zone);
  // A year can have more than four digits there.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > last) {
    return `Choose a day up to ${longDay(last, now, zone, language)}.`;
  }
  return day <= dayOf(now, zone) ? "Choose tomorrow or a later day." : undefined;
}

/** The threads whose time comes first are first, and those with no time are last. */
export const soonest = <T extends Timed>(threads: T[]): T[] =>
  threads.toSorted((a, b) => timeOf(a) - timeOf(b) || 0);

const timeOf = ({ timer }: Timed) => (timer ? Date.parse(timer.at) : Infinity);

/**
 * Sorted threads in groups, one for each day. Rules run up to an hour after a time has come, so one that has passed counts
 * as today. Without a time there is no day.
 */
export function inDays<T extends Timed>(
  threads: T[],
  now: Date,
  zone: Zone,
): { day: string | undefined; threads: T[] }[] {
  const today = dayOf(now, zone);
  const groups = new Map<string | undefined, T[]>();
  for (const one of threads) {
    const own = one.timer && dayOf(one.timer.at, zone);
    const day = own !== undefined && own < today ? today : own;
    groups.set(day, [...(groups.get(day) ?? []), one]);
  }
  return [...groups].map(([day, those]) => ({ day, threads: those }));
}

/** A day in words, in the device's own language. The year is there only if it is another than now. */
function say(
  day: string,
  now: Date,
  zone: Zone,
  language: string | undefined,
  options: Intl.DateTimeFormatOptions,
): string {
  const isOtherYear = day.slice(0, 4) !== dayOf(now, zone).slice(0, 4);
  return new Intl.DateTimeFormat(language, {
    ...options,
    ...(isOtherYear && { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(day));
}

/** Such as "Friday 8 January". */
export const longDay = (day: string, now: Date, zone: Zone, language?: string) =>
  say(day, now, zone, language, { weekday: "long", day: "numeric", month: "long" });

/** Such as "8 Jan". */
export const shortDay = (day: string, now: Date, zone: Zone, language?: string) =>
  say(day, now, zone, language, { day: "numeric", month: "short" });

/** Such as "Fri", and the number of the day. */
export const weekday = (day: string, language?: string) =>
  new Intl.DateTimeFormat(language, { weekday: "short", timeZone: "UTC" }).format(new Date(day));
export const numberOf = (day: string, language?: string) =>
  new Intl.DateTimeFormat(language, { day: "numeric", timeZone: "UTC" }).format(new Date(day));

/** An hour of the day, such as "7 am". */
export const sayHour = (hour: number, language?: string) =>
  new Intl.DateTimeFormat(language, { hour: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, 0, 1, hour)),
  );
