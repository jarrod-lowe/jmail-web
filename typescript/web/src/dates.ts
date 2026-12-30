/** When something was, as short as a list needs, in the device's own language and time zone. */
export function shortTime(at: string, now: Date, language?: string, timeZone?: string): string {
  const then = new Date(at);
  const zone = timeZone === undefined ? {} : { timeZone };
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, ...zone }).format(then);

  const [thisDay, thisYear] = day(now, zone);
  const [thatDay, thatYear] = day(then, zone);
  const ago = thisDay - thatDay;
  if (ago === 0) {
    return format({ hour: "numeric", minute: "2-digit" });
  }
  if (ago === 1) {
    const word = new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(-1, "day");
    return word.charAt(0).toLocaleUpperCase(language) + word.slice(1);
  }
  if (ago > 1 && ago < 7) {
    return format({ weekday: "short" });
  }
  const date = { day: "numeric", month: "short" } as const;
  return format(thisYear === thatYear ? date : { ...date, year: "numeric" });
}

/** The same with the time of day, for a message that is open. */
export function fullTime(at: string, now: Date, language?: string, timeZone?: string): string {
  const time = shortTime(at, new Date(at), language, timeZone);
  const short = shortTime(at, now, language, timeZone);
  return short === time ? time : `${short} ${time}`;
}

/** The number of the day, counted from 1970, and the year. A day can have 23 or 25 hours. */
function day(when: Date, zone: { timeZone?: string }): [number, number] {
  const parts = new Intl.DateTimeFormat("en-u-ca-gregory-nu-latn", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    ...zone,
  }).formatToParts(when);
  const part = (type: string) => Number(parts.find((one) => one.type === type)?.value);
  const year = part("year");
  return [Date.UTC(year, part("month") - 1, part("day")) / 86_400_000, year];
}
