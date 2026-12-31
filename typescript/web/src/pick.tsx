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

/** The labels of a thread, to tick. The ticks take effect together when this goes, however that happens. */
export function PickLabels({
  labels,
  thread,
  onPicked,
  onManage,
  onClose,
}: {
  labels: OwnLabel[];
  thread: Thread;
  onPicked: (picked: Picked) => void;
  onManage: () => void;
  onClose: () => void;
}) {
  const shown = labelsOn(thread, labels).map(({ id }) => id);
  // As they were at first. What another device changes meanwhile stays as that has it.
  const [was] = useState<ReadonlySet<string>>(() => new Set(shown));
  const [on, setOn] = useState(was);
  /** The names of new labels, and whether each is ticked. */
  const [fresh, setFresh] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [typed, setTyped] = useState("");
  const [isFull, setFull] = useState(false);
  // On a phone the keyboard would hide the labels.
  const [isTouched] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const input = useRef<HTMLInputElement>(null);

  const finish = useEffectEvent(() => {
    const putOn = new Set(labels.flatMap(({ id }) => (on.has(id) && !was.has(id) ? [id] : [])));
    const create: string[] = [];
    for (const [name, isOn] of fresh) {
      // Another device may have made it by now.
      const there = labels.find((one) => sameName(one.name, name));
      if (isOn && !there) {
        create.push(name);
      } else if (isOn && there && !was.has(there.id)) {
        putOn.add(there.id);
      }
    }
    const takeOff = labels.flatMap(({ id }) => (was.has(id) && !on.has(id) ? [id] : []));
    onPicked({ putOn: [...putOn], takeOff, create });
  });
  useLayoutEffect(() => () => finish(), []);

  /** Those that were deleted, and that core still counts. */
  const hidden = countOn(thread) - shown.length;
  const ticked =
    hidden +
    labels.filter(({ id }) => on.has(id)).length +
    [...fresh.values()].filter(Boolean).length;
  /** Whether one more label can be put on. If not, that is said. */
  const hasRoom = () => {
    setFull(ticked >= MOST_ON_THREAD);
    return ticked < MOST_ON_THREAD;
  };
  const tick = (id: string, isOn: boolean) => {
    if (isOn && !hasRoom()) {
      return;
    }
    const next = new Set(on);
    if (isOn) {
      next.add(id);
    } else {
      next.delete(id);
      setFull(false);
    }
    setOn(next);
  };
  const tickFresh = (name: string, isOn: boolean) => {
    if (isOn && !hasRoom()) {
      return;
    }
    setFresh(new Map([...fresh, [name, isOn]]));
    if (!isOn) {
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
    if (same && !same.isNew && !on.has(same.id)) {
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
      isOn: on.has(id),
      onTick: (isOn: boolean) => tick(id, isOn),
    })),
    ...[...fresh].map(([name, isOn]) => ({
      key: `new ${name}`,
      name,
      isOff: false,
      isOn,
      onTick: (isNow: boolean) => tickFresh(name, isNow),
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
        {rows.map(({ key, name, isOn, isOff, onTick }, nth) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={isOn}
              disabled={isOff}
              data-first={isTouched && nth === 0 ? true : undefined}
              onChange={({ target }) => onTick(target.checked)}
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

function saysHidden(hidden: number): string {
  if (hidden <= 0) {
    return "";
  }
  return ` ${hidden === 1 ? "One that you deleted still counts" : `${hidden} that you deleted still count`}.`;
}
