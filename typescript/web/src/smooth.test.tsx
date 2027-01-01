import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import { account, device, message, ORIGIN, SAVED, services, thread } from "./fakes";
import { createSession } from "./session";
import { Smooth } from "./smooth";

/** The tests' browser draws nothing, so each card is this high here, and the first starts at `start`. */
const HIGH = 100;
let start = (): number => 0;

interface Played {
  card: string;
  isGhost: boolean;
  frames: Keyframe[];
  how: KeyframeAnimationOptions;
  end: () => void;
}
let played: Played[] = [];

const place = (row: Element) => [...document.querySelectorAll("main .row")].indexOf(row);
const nameOf = (row: Element) => row.querySelector("a")?.textContent ?? "";

beforeEach(() => {
  start = () => 0;
  played = [];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const nth = place(this);
    return nth < 0 ? new DOMRect(0, 0, 0, 0) : new DOMRect(10, start() + nth * HIGH, 300, HIGH);
  });
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: function animate(this: Element, frames: Keyframe[], how: KeyframeAnimationOptions) {
      const animation: { onfinish?: () => void } = {};
      const end = () => animation.onfinish?.();
      played.push({ card: nameOf(this), isGhost: place(this) < 0, frames, how, end });
      return animation;
    },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "animate");
  document.head.replaceChildren();
});

/** The look says how long it all takes, and nothing if the user wants less motion. */
function look(time = "0.2s"): void {
  const style = document.createElement("style");
  style.textContent = `.leaving { transition-duration: ${time}; transition-timing-function: linear; }`;
  document.head.append(style);
}

/** Lists of cards, each with its own name. */
const lists = (...all: string[]) => (
  <Smooth>
    <main>
      {all.map((names, nth) => (
        <ul key={nth}>
          {names.split("").map((name) => (
            <li key={name} className="row" data-path={name}>
              <a href={`/${name}`}>{name}</a>
            </li>
          ))}
        </ul>
      ))}
    </main>
  </Smooth>
);
/** Each card that moved, and from how far down, "in" for one that came, and "out" for one that left. */
const moves = () =>
  Object.fromEntries(
    played.map(({ card, isGhost, frames: [first] }) => [
      card,
      isGhost ? "out" : first?.["opacity"] === 0 ? "in" : first?.["transform"],
    ]),
  );
const ghosts = () => [...document.querySelectorAll<HTMLElement>(".leaving > *")];

function change(from: string[], to: string[]): ReturnType<typeof render> {
  const shown = render(lists(...from));
  shown.rerender(lists(...to));
  return shown;
}

test.each<[string, string[], string[], object]>([
  ["one leaves", ["abcd"], ["acd"], { b: "out", c: "translateY(100px)", d: "translateY(100px)" }],
  [
    "one comes on top",
    ["ab"],
    ["cab"],
    { a: "translateY(-100px)", b: "translateY(-100px)", c: "in" },
  ],
  [
    "one goes to the top",
    ["abc"],
    ["cab"],
    { a: "translateY(-100px)", b: "translateY(-100px)", c: "translateY(200px)" },
  ],
  ["the last leaves", ["a"], [""], { a: "out" }],
  ["older ones come at the end", ["ab"], ["abcd"], {}],
  ["the first ones come", [""], ["abc"], {}],
  ["all are others", ["ab"], ["cd"], { a: "out", b: "out" }],
  ["nothing changes", ["ab"], ["ab"], {}],
  [
    "older ones come at the end of the first of two lists",
    ["ab", "yz"],
    ["abc", "yz"],
    { y: "translateY(-100px)", z: "translateY(-100px)" },
  ],
  ["one leaves the first of two", ["ab", "y"], ["a", "y"], { b: "out", y: "translateY(100px)" }],
])("when %s, the cards show it", (_name, from, to, expected) => {
  look();
  change(from, to);
  expect(moves()).toEqual(expected);
});

test("a move takes as long as the look says, and is added to one that is under way", () => {
  look("0.35s");
  change(["ab"], ["b"]);
  expect(played.find(({ card }) => card === "b")?.how).toEqual({
    duration: 350,
    easing: "linear",
    composite: "add",
  });
});

test("one that comes fades in, which can't be added to a card that shows in full", () => {
  look();
  change(["b"], ["ab"]);
  expect(played.find(({ card }) => card === "a")?.how).toEqual({ duration: 200, easing: "linear" });
});

test("nothing moves if the look gives it no time, as with less motion", () => {
  look("0s");
  change(["ab"], ["cb"]);
  expect([played, ghosts()]).toEqual([[], []]);
});

test("cards that stay where they are on the screen don't move, though one came above them", () => {
  look();
  const { rerender } = render(lists("ab"));
  // The browser scrolls by as much.
  start = () => HIGH * (2 - document.querySelectorAll("main .row").length);
  rerender(lists("cab"));
  expect(moves()).toEqual({ c: "in" });
});

test("cards that nobody can see before or after don't move", () => {
  look();
  start = () => -5_000;
  change(["ab"], ["b"]);
  expect(played).toEqual([]);
});

test("a card that left is only a picture, where it was, until it has faded", () => {
  look();
  change(["abc"], ["ac"]);
  const [ghost] = ghosts();
  expect(ghosts()).toHaveLength(1);
  expect(ghost?.style.top).toBe("100px");
  expect([ghost?.style.width, ghost?.style.height]).toEqual(["300px", "100px"]);
  expect(ghost?.dataset["path"]).toBeUndefined();
  expect(ghost?.closest("main")).toBeNull();
  expect(ghost?.closest("[inert]")?.getAttribute("aria-hidden")).toBe("true");
  expect(screen.queryByRole("link", { name: "b" })).toBeNull();
  act(() => played.find(({ isGhost }) => isGhost)?.end());
  expect(ghosts()).toEqual([]);
});

test("it goes with the list", () => {
  look();
  const { unmount } = change(["ab"], ["b"]);
  expect(ghosts()).toHaveLength(1);
  unmount();
  expect(ghosts()).toEqual([]);
});

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const settle = () =>
  act(async () => {
    await new Promise((done) => {
      setTimeout(done, 20);
    });
  });

async function open(): Promise<void> {
  look();
  const world = services();
  const sweep = ["Bike", "Bill", "Tent"].map((subject, nth) =>
    thread({ id: subject.toLowerCase(), subject, lastAt: `2026-12-30T00:0${9 - nth}:00Z` }),
  );
  world.accounts = [account({ id: "home", name: "Home", threads: sweep })];
  for (const one of sweep) {
    world.reads.set(one.id, { thread: one, messages: [message()], more: false });
  }
  const phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  const session = createSession(page, phone.openTab(ORIGIN));
  render(<App session={session} />);
  await act(session.open);
  await settle();
}
async function press(role: string, name: string | RegExp): Promise<void> {
  fireEvent.click(screen.getByRole(role, { name }));
  await settle();
}
const sides = () =>
  screen
    .getByRole("main")
    .className.split(" ")
    .filter((name) => name.startsWith("from-"));

test("a moved thread leaves, the next has the focus, and undoing it brings the card back", async () => {
  await open();
  await press("button", "Move: Bill");
  await press("button", "Desk");
  expect(ghosts().map((one) => one.querySelector(".subject")?.textContent)).toEqual(["Bill"]);
  expect(document.querySelectorAll(".leaving [id]")).toHaveLength(0);
  expect(document.activeElement?.closest("main .row")?.getAttribute("data-path")).toBe(
    "/threads/home/tent",
  );
  played = [];
  await press("button", "Undo");
  expect(played.filter(({ frames: [first] }) => first?.["opacity"] === 0)).toHaveLength(1);
});

test("a thread comes from the right and its list from the left, and nothing else comes from a side", async () => {
  await open();
  expect(sides()).toEqual([]);
  await press("link", /Bike/);
  expect(sides()).toEqual(["from-right"]);
  fireEvent.click(document.querySelector(".back") ?? document.body);
  await settle();
  expect(sides()).toEqual(["from-left"]);
  await press("link", /^Now/);
  expect(sides()).toEqual([]);
  expect(played).toEqual([]);
});

/** A card with others in it, one under it, and as many over it as there are letters. */
const nested = (over: string, inside: string | undefined) => (
  <Smooth>
    <main>
      <ul>
        {over.split("").map((name) => (
          <li key={name} className="row" data-path={name}>
            <a href={`/${name}`}>{name}</a>
          </li>
        ))}
        <li key="fold" className="row" data-path="fold">
          <a href="/fold">fold</a>
          {inside !== undefined && (
            <ul className="nest">
              {inside.split("").map((name) => (
                <li key={name} className="row" data-path={name}>
                  <a href={`/${name}`}>{name}</a>
                </li>
              ))}
            </ul>
          )}
        </li>
        <li key="z" className="row" data-path="z">
          <a href="/z">z</a>
        </li>
      </ul>
    </main>
  </Smooth>
);

test.each<[string, [string, string?], [string, string?], object]>([
  ["unfolds, only those below it move", ["a"], ["a", "bc"], { z: "translateY(-200px)" }],
  ["folds up, those in it just go", ["a", "bc"], ["a"], { z: "translateY(200px)" }],
  [
    "moves, those in it go along and don't move twice",
    ["a", "bc"],
    ["", "bc"],
    { a: "out", fold: "translateY(100px)", z: "translateY(100px)" },
  ],
  [
    "loses one of those in it, that one leaves",
    ["a", "bcd"],
    ["a", "bd"],
    { c: "out", d: "translateY(100px)", z: "translateY(100px)" },
  ],
])("when a card of several %s", (_name, was, is, expected) => {
  look();
  const { rerender } = render(nested(...was));
  rerender(nested(...is));
  expect(moves()).toEqual(expected);
});
