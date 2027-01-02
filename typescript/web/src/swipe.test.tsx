import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { BatchNow } from "./batches";
import type { Thread } from "./core";
import { thread } from "./fakes";
import { NO_FILTERS } from "./filters";
import { keepLeft, ListPage } from "./list";
import { SWEEP } from "./lists";

/** The row of places is 300 wide here, and the screen 1024. */
const WIDTH = 300;
const opened = vi.fn<(path: string) => void>();
const moved = vi.fn<(at: object, thread: object, place: string) => void>();
const many = {
  moveAll: async () => undefined,
  putOffAll: async () => undefined,
  flagAll: async () => undefined,
  readAll: async () => undefined,
  labelAll: async () => undefined,
  tell: () => undefined,
};
/** Ends each glide. */
let glided: (() => void)[] = [];

beforeEach(() => {
  glided = [];
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(WIDTH);
  // The tests' browser has no animations.
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [{ finished: new Promise<void>((end) => void glided.push(end)) }],
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  opened.mockReset();
  moved.mockReset();
  Reflect.deleteProperty(Element.prototype, "getAnimations");
});

const A = thread({ id: "a", subject: "A" });
const B = thread({ id: "b", subject: "B" });
const left = keepLeft()("inbox");
const nothing = () => undefined;
const page = (threads: Thread[], batch?: BatchNow) => (
  <ListPage
    list={SWEEP}
    accounts={[
      {
        id: "home",
        name: "Home",
        counts: [],
        labels: [],
        zone: { timeZone: "Pacific/Auckland", dayStartsAt: 7 },
        page: { threads, more: false },
        older: undefined,
        batch,
        rules: { state: "loading" },
        contacts: { state: "loading" },
      },
    ]}
    now={new Date()}
    refreshing={false}
    failed={false}
    canMoveTo={new Set(["now", "listen", "desk", "think", "day", "archive"])}
    left={left}
    many={many}
    filtering={{ isOpen: false, held: NO_FILTERS, onToggle: nothing, onHold: nothing }}
    onSearch={nothing}
    onClear={nothing}
    onSearchAgain={nothing}
    onSearchBack={nothing}
    onManage={() => undefined}
    onGo={opened}
    onMove={moved}
    onOlder={() => undefined}
    onAgain={() => undefined}
  />
);
const show = () => render(page([A, B]));

const moveOf = (subject: string) => screen.getByRole("button", { name: `Move: ${subject}` });
const rowOf = (subject: string) => moveOf(subject).closest("li") ?? document.body;
const link = (subject: string) => rowOf(subject).querySelector("a") ?? document.body;
const isOpen = (subject: string) => moveOf(subject).getAttribute("aria-expanded") === "true";
const boxes = () => [...document.querySelectorAll(".boxes")];
const shown = (subject: string) => rowOf(subject).style.getPropertyValue("--shown");

type Kind = "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel" | "click";
let clock = 0;
/** What a finger does at a place, some ms after what it did before. */
function finger(kind: Kind, on: Element, [x, y]: [number, number], ms = 100, more = {}): boolean {
  clock += ms;
  const event = createEvent[kind](on, {
    pointerId: 7,
    pointerType: "touch",
    isPrimary: true,
    clientX: x,
    clientY: y,
    ...more,
  });
  Object.defineProperty(event, "timeStamp", { value: clock });
  return fireEvent(on, event);
}
/** A swipe over a card, slow unless it says otherwise, with the click that may follow. */
function swipe(on: Element, by: number, { from = 500, ms = 1000, more = {} } = {}): void {
  finger("pointerDown", on, [from, 100], 1000, more);
  finger("pointerMove", on, [from + by / 2, 100], ms / 2, more);
  finger("pointerMove", on, [from + by, 100], ms / 2, more);
  finger("pointerUp", on, [from + by, 100], 0, more);
  finger("click", on, [from + by, 100], 5);
}
function tap(on: Element): void {
  finger("pointerDown", on, [500, 100], 1000);
  finger("pointerUp", on, [500, 100], 50);
  finger("click", on, [500, 100], 5);
}
const glide = () => act(async () => glided.forEach((end) => end()));

test("the card follows the finger and uncovers the row, which can't be used until it is open", async () => {
  show();
  finger("pointerDown", link("A"), [500, 100]);
  finger("pointerMove", link("A"), [495, 100]);
  expect(boxes()).toHaveLength(0);
  finger("pointerMove", link("A"), [380, 110]);
  expect([rowOf("A").className, shown("A"), isOpen("A")]).toEqual(["row sliding", "120px", false]);
  expect(boxes().map((one) => one.hasAttribute("inert"))).toEqual([true]);
  // It goes no further than the row is wide.
  finger("pointerMove", link("A"), [30, 110]);
  expect(shown("A")).toBe("300px");
  finger("pointerUp", link("A"), [30, 110]);
  expect([rowOf("A").className, isOpen("A")]).toEqual(["row moving gliding", true]);
  expect(boxes().map((one) => one.hasAttribute("inert"))).toEqual([false]);
  await glide();
  expect(rowOf("A").className).toBe("row moving");
  expect(moved).not.toHaveBeenCalled();
});

test.each<[string, number, number, boolean]>([
  ["a third of the way springs back", -100, 1000, false],
  ["further opens it", -110, 1000, true],
  ["a flick opens it", -30, 50, true],
  ["a tiny flick doesn't", -20, 20, false],
  ["to the right does nothing", 200, 1000, false],
])("a swipe: %s, and no thread opens", async (_name, by, ms, opens) => {
  show();
  swipe(link("A"), by, { ms });
  expect(isOpen("A")).toBe(opens);
  await glide();
  expect(boxes()).toHaveLength(opens ? 1 : 0);
  expect(opened).not.toHaveBeenCalled();
  expect(moved).not.toHaveBeenCalled();
  tap(moveOf("B"));
  expect(isOpen("B")).toBe(true);
});

test.each<[string, number, number, boolean]>([
  ["a little to the right leaves it open", 70, 1000, true],
  ["further closes it", 80, 1000, false],
  ["a flick closes it", 30, 50, false],
  ["to the left leaves it open", -200, 1000, true],
])("a swipe of an open row: %s", async (_name, by, ms, stays) => {
  show();
  fireEvent.click(moveOf("A"));
  // On a phone, the row is most of what there is to swipe.
  swipe(screen.getByRole("button", { name: "Now" }), by, { ms });
  expect(isOpen("A")).toBe(stays);
  await glide();
  expect(boxes()).toHaveLength(stays ? 1 : 0);
  expect(moved).not.toHaveBeenCalled();
});

test("only one row is open", async () => {
  show();
  swipe(link("A"), -200);
  swipe(link("B"), -200);
  await glide();
  expect([isOpen("A"), isOpen("B"), boxes().length]).toEqual([false, true, 1]);
});

test.each<[string, object]>([
  ["a mouse", { more: { pointerType: "mouse" } }],
  ["a second finger", { more: { isPrimary: false } }],
  ["one from the left side", { from: 23 }],
  ["one from the right side", { from: 1001 }],
])("%s doesn't slide a card", (_name, how) => {
  show();
  finger("pointerDown", link("A"), [500, 100], 100, { pointerId: 1, isPrimary: false });
  swipe(link("A"), -200, how);
  expect([isOpen("A"), boxes().length]).toEqual([false, 0]);
});

test("a pen does", () => {
  show();
  swipe(link("A"), -200, { more: { pointerType: "pen" } });
  expect(isOpen("A")).toBe(true);
});

test("a scroll that starts on a card doesn't slide it, wherever it goes after that", () => {
  show();
  finger("pointerDown", link("A"), [500, 100]);
  finger("pointerMove", link("A"), [490, 110]);
  finger("pointerMove", link("A"), [200, 110]);
  expect(boxes()).toHaveLength(0);
  finger("pointerCancel", link("A"), [200, 110]);
  expect(isOpen("A")).toBe(false);
});

test("a finger doesn't slide a card while text is selected", () => {
  show();
  getSelection()?.selectAllChildren(link("B"));
  swipe(link("A"), -200);
  expect(isOpen("A")).toBe(false);
  getSelection()?.removeAllRanges();
});

test.each([false, true])("if the browser takes the finger, open stays %s", async (was) => {
  show();
  if (was) {
    fireEvent.click(moveOf("A"));
  }
  finger("pointerDown", link("A"), [500, 100]);
  finger("pointerMove", link("A"), [was ? 750 : 250, 100]);
  expect(rowOf("A").className).toBe("row sliding");
  finger("pointerCancel", link("A"), [0, 0]);
  expect(isOpen("A")).toBe(was);
  await glide();
  expect(rowOf("A").className).toBe(was ? "row moving" : "row");
});

test("a list that comes again under the finger changes nothing", () => {
  const { rerender } = show();
  finger("pointerDown", link("A"), [500, 100]);
  finger("pointerMove", link("A"), [400, 100]);
  rerender(page([thread({ id: "c", subject: "C" }), B, { ...A, unread: true }]));
  expect([rowOf("A").className, shown("A")]).toEqual(["row sliding", "100px"]);
  finger("pointerMove", link("A"), [300, 100]);
  expect(shown("A")).toBe("200px");
  finger("pointerUp", link("A"), [300, 100]);
  expect(isOpen("A")).toBe(true);
});

test("a thread that goes away under the finger isn't open when it comes back", async () => {
  const { rerender } = show();
  finger("pointerDown", link("A"), [500, 100]);
  finger("pointerMove", link("A"), [300, 100]);
  rerender(page([B]));
  finger("pointerUp", document.body, [300, 100]);
  await glide();
  rerender(page([A, B]));
  expect([rowOf("A").className, boxes().length]).toEqual(["row", 0]);
});

test("a tap on a card only closes the row that is open, and the next one opens a thread", () => {
  show();
  for (const subject of ["A", "B"]) {
    swipe(link("A"), -200);
    tap(link(subject));
    expect(isOpen("A")).toBe(false);
    expect(opened).not.toHaveBeenCalled();
  }
  tap(link("B"));
  expect(opened.mock.calls).toEqual([["/threads/home/b"]]);
});

test("with a mouse, a press on another card still opens it", () => {
  show();
  fireEvent.click(moveOf("A"));
  finger("pointerDown", link("B"), [500, 100], 100, { pointerType: "mouse" });
  finger("pointerUp", link("B"), [500, 100], 100, { pointerType: "mouse" });
  finger("click", link("B"), [500, 100]);
  expect(isOpen("A")).toBe(false);
  expect(opened).toHaveBeenCalledTimes(1);
});

test.each([true, false])(
  "a place takes the first tap, once, with a click after it: %s",
  (comes) => {
    show();
    swipe(link("A"), -200);
    const desk = screen.getByRole("button", { name: "Desk" });
    finger("pointerDown", desk, [500, 100]);
    finger("pointerUp", desk, [505, 100], 50);
    if (comes) {
      // The card has gone, so it comes to the one that is there now.
      finger("click", link("B"), [505, 100], 5);
    }
    expect(moved.mock.calls.map(([, , place]) => place)).toEqual(["desk"]);
    expect(opened).not.toHaveBeenCalled();
  },
);

test("while threads are chosen, a swipe does nothing", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Choose: A" }));
  swipe(rowOf("B"), -200);
  expect(boxes().filter((one) => one.closest(".row"))).toEqual([]);
  expect(isOpen("B")).toBe(false);
});

const shop = (id: string) =>
  thread({
    id,
    subject: id.toUpperCase(),
    senderKind: "bulk",
    people: [{ kind: "email", value: "orders@books.example", name: "Books" }],
  });

test("a swipe over the card of one sender opens the row for all, and over one in it only that one's", async () => {
  const batch: BatchNow = {
    nth: 1,
    kind: "first",
    size: 2,
    added: 0,
    next: 0,
    isShort: false,
    waits: false,
  };
  render(page([shop("c"), shop("d")], batch));
  const all = screen.getByRole("button", { name: "Move all 2 from Books" });
  const face = screen.getByRole("button", { name: /2 threads/ });
  tap(face);
  swipe(face, -200);
  await glide();
  expect([all.getAttribute("aria-expanded"), isOpen("C"), isOpen("D")]).toEqual([
    "true",
    false,
    false,
  ]);
  expect(boxes()).toHaveLength(1);
  swipe(link("D"), -200);
  await glide();
  expect([all.getAttribute("aria-expanded"), isOpen("C"), isOpen("D")]).toEqual([
    "false",
    false,
    true,
  ]);
});
