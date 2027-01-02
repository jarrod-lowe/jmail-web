import { expect, test } from "vitest";
import { openCore } from "./core";
import { API, ruleParts } from "./fakes";
import { eventName, lineOf } from "./words";

const labels = [{ id: "lb_school", name: "School" }];
const say = (step: unknown, names = ruleParts(), when = "message.arrives") => {
  const { kind, parts } = lineOf(step, { names, when, labels });
  return `${kind ?? "-"}|${parts.map(({ text }) => text).join("")}`;
};
const message = { message: { ref: "trigger.message" } };
const thread = { ref: "message.thread" };
const UNKNOWN = "something that this app doesn’t know";

test("an event has core's name", () => {
  expect(eventName("message.arrives", ruleParts())).toBe("Message arrives");
  expect(eventName("moon.rises", ruleParts())).toBe(`When ${UNKNOWN} happens`);
});

test("every name comes from core", async () => {
  // As if each were in another language, and none like what the rule is written with.
  const translated = JSON.stringify(ruleParts(), (key, value: unknown) =>
    ["name", "yes", "no"].includes(key) && typeof value === "string"
      ? `~${value.toUpperCase()}`
      : value,
  );
  const other = await openCore(
    API,
    async () => "a",
    async () => new Response(translated),
  ).ruleParts("mi");
  expect(say({ if: ["findThread.youWrote", "isNot", [true]] }, other)).toBe(
    "~IF|~FIND THREAD › ~YOU WROTE ~IS NOT ~YES",
  );
  expect(say({ do: "setMessage", args: { ...message, senderKind: "bulk" } }, other)).toBe(
    "~DO|~SET MESSAGE ~MESSAGE: ~TRIGGER › ~MESSAGE, ~SENDER KIND: ~BULK",
  );
  expect(say({ do: "joinThread", args: { thread: { id: "new" } } }, other)).toBe(
    "~DO|~JOIN THREAD ~THREAD: ~NEW THREAD",
  );
  expect(say({ do: "moveThread", args: { place: { id: "now" } } }, other)).toBe(
    "~DO|~MOVE THREAD ~PLACE: ~NOW",
  );
});

test.each<[unknown, string]>([
  [{ run: "findThread", args: message }, "Run|Find thread message: trigger › message"],
  [{ if: ["findThread.thread", "exists"] }, "If|Find thread › thread exists"],
  [{ if: ["findThread.youWrote", "isNot", [true]] }, "If|Find thread › you wrote is not yes"],
  [
    { if: ["message.domains", "contains", ["a.example", "B.example"]] },
    "If|Message › domains contains a.example or B.example",
  ],
  [{ if: ["message.toCount", "atLeast", [5]] }, "If|Message › to count at least 5"],
  [
    { if: ["thread.place", "is", [{ id: "inbox" }, { id: "day" }]] },
    "If|Thread › place is Sweep or Day",
  ],
  [{ if: ["github.result", "is", ["failedAtStartup"]] }, "If|GitHub › result is failed at startup"],
  [{ if: ["message.subject", "is", ["iPhone"]] }, "If|Message › subject is iPhone"],
  [{ if: ["message.subject", "is", [""]] }, "If|Message › subject is (empty)"],
  [
    { do: "joinThread", args: { ...message, thread: { id: "new" } } },
    "Do|Join thread message: trigger › message, thread: New thread",
  ],
  [
    { do: "labelThread", args: { thread, label: { id: "lb_school" } } },
    "Do|Label thread thread: Message › thread, label: School",
  ],
  [{ do: "labelThread", args: { label: { id: "flagged" } } }, "Do|Label thread label: Flagged"],
  [{ do: "setMessage", args: { seen: false } }, "Do|Set message seen: no"],
  [{ do: "setMessage", args: { senderKind: "bulk" } }, "Do|Set message sender kind: bulk"],
  [{ stop: true }, "Stop|No rule below it in this list runs"],
])("a step says what it has in it: %j", (step, says) => {
  expect(say(step)).toBe(says);
});

test.each<[unknown, string]>([
  [
    { do: "labelThread", args: { label: { id: "lb_gone" } } },
    "Do|Label thread label: a label that isn’t there",
  ],
  [
    { do: "joinThread", args: { thread: { id: "mfrggzdfmztwq2lknnwg23tpob" } } },
    "Do|Join thread thread: one certain thread",
  ],
  [
    { do: "moveThread", args: { place: { id: "attic" } } },
    "Do|Move thread place: something that this app doesn’t know",
  ],
  [
    { do: "moveThread", args: { place: ["now"] } },
    "Do|Move thread place: something that this app doesn’t know",
  ],
  [{ run: "teaLeaves", args: message }, "Run|Something that this app doesn’t know"],
  [{ do: "toString" }, "Do|Something that this app doesn’t know"],
  [{ if: ["teaLeaves.say", "is", ["yes"]] }, "If|Something that this app doesn’t know"],
  [{ if: ["message.smell", "is", ["rose"]] }, "If|Something that this app doesn’t know"],
  [{ if: ["message.from", "rhymesWith", ["rose"]] }, "If|Something that this app doesn’t know"],
  [
    { if: ["github.result", "is", ["failed", "wonPrize"]] },
    "If|GitHub › result is failed or something that this app doesn’t know",
  ],
  [
    { do: "setMessage", args: { colour: "red" } },
    "Do|Set message something that this app doesn’t know: something that this app doesn’t know",
  ],
  [
    { do: "moveThread", args: { thread: { ref: "teaLeaves.thread" } } },
    "Do|Move thread thread: something that this app doesn’t know",
  ],
  [{ wait: 5 }, "-|A step with something that this app doesn’t know"],
  [{ if: [5] }, "-|A step with something that this app doesn’t know"],
  [null, "-|A step with something that this app doesn’t know"],
])("what the app doesn't know it says so of, and shows no ID: %j", (step, says) => {
  expect(say(step)).toBe(says);
});

const itsThread = { thread: { ref: "trigger.thread" } };
const sayLater = (step: unknown) => say(step, ruleParts(), "time.comes");

test.each<[unknown, string]>([
  [{ if: ["timer.next", "exists"] }, "If|Timer › next exists"],
  [{ if: ["timer.by", "is", ["you"]] }, "If|Timer › by is you"],
  [{ if: ["timer.what", "is", ["bins", 3, true]] }, "If|Timer › what is “bins” or 3 or yes"],
  [
    { if: ["timer.goTo", "is", [{ id: "archive" }, { id: "lb_school" }, { id: "lb_gone" }]] },
    "If|Timer › goTo is Archive or School or a label that isn’t there",
  ],
  [
    { do: "moveThread", args: { ...itsThread, place: { ref: "timer.next" } } },
    "Do|Move thread thread: trigger › thread, place: Timer › next",
  ],
  [
    {
      do: "setTimer",
      args: { ...itsThread, at: { ref: "times.time" }, next: { id: "archive" }, what: "bins" },
    },
    "Do|Set timer thread: trigger › thread, at: Times › time, next: Archive, what: “bins”",
  ],
  [
    { do: "setTimer", args: { ...itsThread, what: { ref: "timer.what" }, again: false } },
    "Do|Set timer thread: trigger › thread, what: Timer › what, again: no",
  ],
  // While the user names it.
  [{ if: ["timer.", "exists"] }, "If|Timer › … exists"],
  [{ do: "setTimer", args: { "": undefined } }, "Do|Set timer …: …"],
])("a timer's values have the names that the rule chose: %j", (step, says) => {
  expect(sayLater(step)).toBe(says);
});

test.each<[unknown, string]>([
  // Core gives these names to nobody.
  [{ if: ["timer.thread", "exists"] }, `If|S${UNKNOWN.slice(1)}`],
  [{ if: ["timer.Next day", "exists"] }, `If|S${UNKNOWN.slice(1)}`],
  [{ if: ["timer.a.b", "exists"] }, `If|S${UNKNOWN.slice(1)}`],
  [{ if: ["timer", "exists"] }, `If|S${UNKNOWN.slice(1)}`],
  // Only some modules and actions have such values.
  [{ if: ["thread.next", "exists"] }, `If|S${UNKNOWN.slice(1)}`],
  [{ do: "setTimer", args: { by: "me" } }, `Do|Set timer ${UNKNOWN}: ${UNKNOWN}`],
  [{ do: "moveThread", args: { next: "now" } }, `Do|Move thread ${UNKNOWN}: ${UNKNOWN}`],
])("any other name is still unknown: %j", (step, says) => {
  expect(sayLater(step)).toBe(says);
});
