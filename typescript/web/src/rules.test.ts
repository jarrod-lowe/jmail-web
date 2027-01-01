import { expect, test } from "vitest";
import { lineOf, nameOf, titleOf } from "./rules";

const labels = [{ id: "lb_school", name: "School" }];
const say = (step: unknown) => {
  const { kind, parts } = lineOf(step, labels);
  return `${kind ?? "-"}|${parts.map(({ text }) => text).join("")}`;
};
const message = { message: { ref: "trigger.message" } };
const thread = { ref: "message.thread" };

test("core's names have spaces put in, and nothing else", () => {
  expect(["youWrote", "isNot", "message.arrives", "my-module"].map(nameOf)).toEqual([
    "you wrote",
    "is not",
    "message arrives",
    "my module",
  ]);
  expect(titleOf("message.arrives")).toBe("Message arrives");
});

test.each<[unknown, string]>([
  [{ run: "findThread", args: message }, "Run|Find thread message: trigger › message"],
  [{ if: ["findThread.thread", "exists"] }, "If|find thread › thread exists"],
  [{ if: ["findThread.youWrote", "isNot", [true]] }, "If|find thread › you wrote is not yes"],
  [
    { if: ["message.domains", "contains", ["a.example", "B.example"]] },
    "If|message › domains contains a.example or B.example",
  ],
  [{ if: ["message.toCount", "atLeast", [5]] }, "If|message › to count at least 5"],
  [
    { if: ["thread.place", "is", [{ id: "inbox" }, { id: "day" }]] },
    "If|thread › place is Sweep or A day",
  ],
  [{ if: ["github.result", "is", ["failedAtStartup"]] }, "If|github › result is failed at startup"],
  [{ if: ["message.subject", "is", ["iPhone"]] }, "If|message › subject is iPhone"],
  [{ if: ["message.subject", "is", [""]] }, "If|message › subject is (empty)"],
  [
    { do: "joinThread", args: { ...message, thread: { id: "new" } } },
    "Do|Join thread message: trigger › message, thread: new thread",
  ],
  [
    { do: "labelThread", args: { thread, label: { id: "lb_school" } } },
    "Do|Label thread thread: message › thread, label: School",
  ],
  [{ do: "labelThread", args: { label: { id: "flagged" } } }, "Do|Label thread label: Flagged"],
  [{ do: "setMessage", args: { read: false } }, "Do|Set message read: no"],
  [
    { do: "setMessage", args: { senderKind: "mailingList" } },
    "Do|Set message sender kind: mailing list",
  ],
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
  [{ wait: 5 }, "-|A step with something that this app doesn’t know"],
  [{ if: [5] }, "-|A step with something that this app doesn’t know"],
  [null, "-|A step with something that this app doesn’t know"],
])("what the app doesn't know it says so of, and shows no ID: %j", (step, says) => {
  expect(say(step)).toBe(says);
});
