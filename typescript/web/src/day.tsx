import { type FormEvent, useState } from "react";
import type { Thread } from "./core";
import {
  dayOf,
  dayProblem,
  lastDay,
  longDay,
  nextDays,
  numberOf,
  sayHour,
  shortDay,
  weekday,
  type Zone,
} from "./days";
import { Dialog } from "./dialog";
import { DAY } from "./lists";
import { Problem } from "./parts";

/** The day that threads wait for, if it is one and the same for all. */
function dayFor(threads: Thread[], zone: Zone): string | undefined {
  const days = new Set(
    threads.map(({ place, timer }) =>
      place === DAY.id && timer ? dayOf(timer.at, zone) : undefined,
    ),
  );
  const [day] = days;
  return days.size === 1 ? day : undefined;
}

/** That day in short, for the button that changes it. */
export function dayOn(threads: Thread[], zone: Zone | undefined, now: Date): string | undefined {
  const day = zone && dayFor(threads, zone);
  return zone && day !== undefined ? shortDay(day, now, zone) : undefined;
}

/** Asks until which day to put threads off. Pressing a day is all it takes. */
export function PickDay({
  threads,
  zones,
  onPick,
  onClose,
}: {
  threads: Thread[];
  /** Those of the threads' accounts. The days are as in the first. */
  zones: [Zone, ...Zone[]];
  onPick: (day: string) => void;
  onClose: () => void;
}) {
  const [zone, ...others] = zones;
  // As it was when it opened, so that no day changes under a finger.
  const [now] = useState(() => new Date());
  const [set] = useState(() => dayFor(threads, zone));
  const days = nextDays(now, zone);
  const today = dayOf(now, zone);
  const isLater = set !== undefined && !days.includes(set) && set > today;
  const [later, setLater] = useState(isLater ? set : "");
  const [problem, setProblem] = useState<string>();
  const at = others.every(({ dayStartsAt }) => dayStartsAt === zone.dayStartsAt)
    ? ` at ${sayHour(zone.dayStartsAt)}`
    : "";
  /**
   * Tomorrow in one account can be today in another, so each has to take it. The dialog may have been open since
   * yesterday, so that goes by the time that it is now.
   */
  const pick = (day: string) => {
    const pressed = new Date();
    const why = zones.map((one) => dayProblem(day, pressed, one)).find((one) => one !== undefined);
    setProblem(why);
    if (why === undefined) {
      onPick(day);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    pick(later);
  };
  return (
    <Dialog title="Which day?" onClose={onClose}>
      <p className="quiet">
        {threads.length > 1 ? "Their" : "Its"} time comes{at} that day.
      </p>
      <fieldset className="calendar" aria-label="The next two weeks">
        <span>
          <small>Today</small>
          {numberOf(today)}
        </span>
        {days.map((day, nth) => (
          <button
            key={day}
            type="button"
            data-first={nth === 0 ? true : undefined}
            aria-label={longDay(day, now, zone)}
            aria-pressed={set === undefined ? undefined : day === set}
            onClick={() => pick(day)}
          >
            <small>{weekday(day)}</small>
            {numberOf(day)}
          </button>
        ))}
      </fieldset>
      {/* The browser would say what is wrong in its own way, and an iPhone not at all. */}
      <form className="later" noValidate onSubmit={submit}>
        <label>
          Or a later day
          <input
            type="date"
            min={days[0]}
            max={lastDay(now, zone)}
            value={later}
            onChange={({ target }) => {
              setLater(target.value);
              setProblem(undefined);
            }}
          />
        </label>
        <button type="submit" className="btn">
          Set
        </button>
      </form>
      <Problem says={problem} />
    </Dialog>
  );
}
