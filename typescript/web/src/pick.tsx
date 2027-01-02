import { type FormEvent, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { Thread } from "./core";
import { Dialog } from "./dialog";
import { Icon } from "./icons";
import {
  byName,
  countOn,
  fold,
  labelsOn,
  MOST_ON_THREAD,
  nameProblem,
  type OwnLabel,
  roomProblem,
  sameName,
  tidy,
  TOO_MANY_ON_THREAD,
} from "./labels";
import { Button } from "./parts";
import type { Picked } from "./session";

const FIND = "Find a label, or type a new one";

/** The labels of one or more threads, to tick. One that only some have is mixed until the user ticks it. The ticks take effect together when this goes, however that happens. */
export function PickLabels({
  labels,
  threads,
  onPicked,
  onManage,
  onClose,
}: {
  labels: OwnLabel[];
  threads: Thread[];
  onPicked: (picked: Picked) => void;
  onManage: () => void;
  onClose: () => void;
}) {
  // As they were at first. What another device changes meanwhile stays as that has it.
  const [was] = useState(() => {
    const has = threads.map((one) => new Set(labelsOn(one, labels).map(({ id }) => id)));
    const some = labels.filter(({ id }) => has.some((one) => one.has(id)));
    return new Map(some.map(({ id }) => [id, has.every((one) => one.has(id)) ? "all" : "some"]));
  });
  /** What the user ticked, or took the tick from. */
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const isOn = (id: string) => ticks.get(id) ?? was.get(id) === "all";
  const isMixed = (id: string) => !ticks.has(id) && was.get(id) === "some";
  /** The names of new labels, and whether each is ticked. */
  const [fresh, setFresh] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [typed, setTyped] = useState("");
  const [isFull, setFull] = useState(false);
  // On a phone the keyboard would hide the labels.
  const [isTouched] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const input = useRef<HTMLInputElement>(null);

  const finish = useEffectEvent(() => {
    const isNews = (id: string) => isOn(id) && was.get(id) !== "all";
    const putOn = new Set(labels.flatMap(({ id }) => (isNews(id) ? [id] : [])));
    const create: string[] = [];
    for (const [name, isTicked] of fresh) {
      // Another device may have made it by now.
      const there = labels.find((one) => sameName(one.name, name));
      if (isTicked && !there) {
        create.push(name);
      } else if (isTicked && there && was.get(there.id) !== "all") {
        putOn.add(there.id);
      }
    }
    const takeOff = labels.flatMap(({ id }) =>
      was.has(id) && !isOn(id) && !isMixed(id) ? [id] : [],
    );
    onPicked({ putOn: [...putOn], takeOff, create });
  });
  useLayoutEffect(() => () => finish(), []);

  /** Those that were deleted, and that core still counts. */
  const hiddenOn = (one: Thread) => countOn(one) - labelsOn(one, labels).length;
  const [only, ...others] = threads;
  const hidden = only && others.length === 0 ? hiddenOn(only) : 0;
  const freshOn = [...fresh.values()].filter(Boolean).length;
  /** How many labels a thread is to have. */
  const ticked = (one: Thread) => {
    const has = new Set(one.labels.map(({ id }) => id));
    const own = labels.filter(({ id }) => (isMixed(id) ? has.has(id) : isOn(id)));
    return hiddenOn(one) + own.length + freshOn;
  };
  /** Whether one more label can be put on any of them. If not, that is said. Core leaves out those that are full. */
  const hasRoom = () => {
    const isRoom = threads.some((one) => ticked(one) < MOST_ON_THREAD);
    setFull(!isRoom);
    return isRoom;
  };
  /** The Enter key only puts a label on. */
  const tick = (id: string, isEnter = false) => {
    let isNow = !isOn(id);
    if (isNow && !hasRoom()) {
      if (!isMixed(id) || isEnter) {
        return;
      }
      // The others have no room for it, but it can still be taken off those that have it.
      isNow = false;
    }
    const next = new Map(ticks);
    if (!isEnter && was.get(id) === "some" && ticks.get(id) === false) {
      // It was mixed, then ticked, then not, and is mixed again.
      next.delete(id);
    } else {
      next.set(id, isNow);
    }
    if (!isNow) {
      setFull(false);
    }
    setTicks(next);
  };
  const tickFresh = (name: string, isNow: boolean) => {
    if (isNow && !hasRoom()) {
      return;
    }
    setFresh(new Map([...fresh, [name, isNow]]));
    if (!isNow) {
      setFull(false);
    }
  };

  const wanted = tidy(typed);
  const same = labels.find(({ name }) => sameName(name, wanted));
  const sameFresh = [...fresh.keys()].find((name) => sameName(name, wanted));
  const isNew = wanted !== "" && !same && sameFresh === undefined;
  const problem = isNew
    ? (nameProblem(wanted, labels) ?? roomProblem(labels, fresh.size + 1))
    : undefined;
  const create = () => {
    if (problem === undefined && hasRoom()) {
      tickFresh(wanted, true);
      setTyped("");
      input.current?.focus();
    }
  };
  /** The Enter key. */
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isNew) {
      create();
      return;
    }
    if (same && !same.isNew && !isOn(same.id)) {
      tick(same.id, true);
    } else if (sameFresh !== undefined && !fresh.get(sameFresh)) {
      tickFresh(sameFresh, true);
    }
    setTyped("");
  };

  const rows = [
    ...labels.map(({ id, name, isNew: isOff = false }) => ({
      key: id,
      name,
      isOff,
      isTicked: isOn(id),
      isPart: isMixed(id),
      onTick: () => tick(id),
    })),
    ...[...fresh].map(([name, isTicked]) => ({
      key: `new ${name}`,
      name,
      isOff: false,
      isTicked,
      isPart: false,
      onTick: () => tickFresh(name, !isTicked),
    })),
  ]
    .filter(({ name }) => fold(name).includes(fold(wanted)))
    .toSorted(byName);
  return (
    <Dialog title="Labels" onClose={onClose}>
      <form onSubmit={submit}>
        <input
          ref={input}
          aria-label={FIND}
          placeholder={FIND}
          value={typed}
          autoComplete="off"
          data-first={isTouched && labels.length > 0 ? undefined : true}
          onChange={({ target }) => setTyped(target.value)}
        />
      </form>
      <fieldset className="ticks" aria-label="Labels">
        {rows.map(({ key, name, isTicked, isPart, isOff, onTick }, nth) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={isTicked}
              ref={(box) => {
                // HTML has no word for it.
                if (box) {
                  box.indeterminate = isPart;
                }
              }}
              disabled={isOff}
              data-first={isTouched && nth === 0 ? true : undefined}
              onChange={onTick}
            />
            <bdi>{name}</bdi>
          </label>
        ))}
        {isNew && problem === undefined && (
          <button type="button" onClick={create}>
            <Icon name="plus" />
            <span>
              Create “<bdi>{wanted}</bdi>”
            </span>
          </button>
        )}
        {rows.length === 0 && wanted === "" && (
          <p className="quiet">You have no labels yet. Type a name above to make one.</p>
        )}
      </fieldset>
      {/* These are always there, as a screen reader says only what changes in them. */}
      <output className="quiet">{problem}</output>
      <p className="wrong" role="alert">
        {isFull && `${TOO_MANY_ON_THREAD} Take one off first.${saysHidden(hidden)}`}
      </p>
      <div className="end">
        <Button onPress={onManage} quiet>
          Manage labels
        </Button>
        <Button onPress={onClose}>Done</Button>
      </div>
    </Dialog>
  );
}

/** Says that deleted labels count too, if there are any. */
export function saysHidden(hidden: number): string {
  if (hidden <= 0) {
    return "";
  }
  return ` ${hidden === 1 ? "One that you deleted still counts" : `${hidden} that you deleted still count`}.`;
}
