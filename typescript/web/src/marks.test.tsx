import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Message, Thread } from "./core";
import { account, device, message, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** Which messages of an open thread are seen, through the real screens. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const PATH = "/threads/madeup1/kiaora";
const CALL = `/v1/accounts/madeup1/threads/kiaora`;
const THREADS = "/v1/accounts/madeup1/threads:modify";
const MESSAGES = "/v1/accounts/madeup1/messages:modify";

let world: ReturnType<typeof services>;
let phone: ReturnType<typeof device>;
/** The user scrolls to what came last. */
let seeAll: () => void;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
  });
  world = services();
  world.live.works = true;
  phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  const awaited = new Map<Element, () => void>();
  seeAll = () => {
    for (const see of awaited.values()) {
      see();
    }
  };
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly #said: (entries: object[]) => void;
      constructor(said: (entries: object[]) => void) {
        this.#said = said;
      }
      observe(target: Element) {
        awaited.set(target, () => this.#said([{ target, intersectionRatio: 1 }]));
      }
      disconnect() {
        awaited.clear();
      }
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (time: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(time);
  });
const after = (what: () => void) =>
  act(async () => {
    what();
    await vi.advanceTimersByTimeAsync(0);
  });
const click = (one: Element | null | undefined) =>
  after(() => fireEvent.click(one ?? document.createElement("i")));

/** An invented message with a name of its own, which is its ID too. */
const from = (id: string, more: Partial<Message> = {}) =>
  message({
    id,
    participants: [{ role: "from", kind: "email", value: `${id}@example.com`, name: id }],
    ...more,
  });
const unseen = { seen: false };
const suspect = { seen: false, suspect: true };

/** What core has of the thread, and in Sweep. The newest is first. */
function has(messages: Message[], changes: Partial<Thread> = {}): void {
  const isUnseen = messages.some((one) => one.direction === "in" && !one.seen);
  const now = thread({ id: "kiaora", subject: "Kia ora", seen: !isUnseen, ...changes });
  world.reads.set("kiaora", { thread: now, messages, more: false });
  world.accounts = [account({ threads: [now], unseen: isUnseen ? 1 : 0 })];
}
const inCore = () =>
  world.reads
    .get("kiaora")
    ?.messages.filter(({ seen }) => !seen)
    .map(({ id }) => id);

async function show(messages: Message[]): Promise<Tab> {
  has(messages);
  const tab = phone.openTab(ORIGIN + PATH);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await after(() => void session.open());
  await wait(5_000);
  return tab;
}
/** Core says that the thread changed, and the page has fetched it by the end. */
async function says(): Promise<void> {
  await after(() =>
    world.live.publish("/madeup-live/changes/madeup1", JSON.stringify({ threads: ["kiaora"] })),
  );
  await wait(5_000);
}
/** Holds back what core answers to the next call to a path, and gives what lets it go. */
function hold(path: string, given: () => Response): () => Promise<void> {
  let give: (() => void) | undefined;
  const wanted = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(path, async () => {
    await wanted;
    return given();
  });
  return () => after(() => give?.());
}

const card = (id: string) => screen.getByRole("article", { name: new RegExp(`^${id}\\b`) });
const toggle = (id: string) => click(card(id).querySelector("h2 button"));
const button = (id: string) => within(card(id)).queryByRole("button", { name: /^Mark / });
const press = (id: string) => click(button(id));
/** The messages with the envelope, from the top. */
const unseenOnes = () =>
  screen
    .getAllByRole("article")
    .filter((one) => within(one).queryByText("Unseen"))
    .map((one) => one.querySelector(".names")?.textContent);
const unfolded = () =>
  [...document.querySelectorAll("h2 button")].map((one) => one.getAttribute("aria-expanded"));
const leave = () => click(document.querySelector(".back"));
const open = () => click(screen.getByRole("link", { name: /Kia ora/ }));
const sweep = () => screen.getByRole("link", { name: /^Sweep \d/ }).textContent;
/** Whether the list says that the thread is unseen, and the number on Sweep. */
const listed = () => [
  screen.getByRole("link", { name: /Kia ora/ }).classList.contains("unseen"),
  sweep(),
];
const NEW = [true, "Sweep 1 conversation, 1 unseen"];
const OLD = [false, "Sweep 1 conversation"];
const marks = (seen: boolean, ...messages: string[]) => ({ thread: "kiaora", messages, seen });
const refusal = () => new Response(null, { status: 404 });

test("only a message that came in can be marked, once it is unfolded", async () => {
  await show([from("Ana"), from("Ben"), from("You", { direction: "out" })]);
  expect(button("Ana")?.textContent).toBe("Mark unseen");
  expect(button("Ben")).toBeNull();
  await toggle("Ben");
  await toggle("You");
  expect(button("Ben")?.textContent).toBe("Mark unseen");
  expect(button("You")).toBeNull();
});

test("Mark unseen stays in the thread, and the envelope stays on the message when it is folded", async () => {
  const tab = await show([from("Ana"), from("Ben")]);
  await toggle("Ben");
  await press("Ben");
  expect(new URL(tab.location.href).pathname).toBe(PATH);
  expect([unseenOnes(), button("Ben")?.textContent]).toEqual([["Ben"], "Mark seen"]);
  expect([world.marks, world.changes, inCore()]).toEqual([[marks(false, "Ben")], [], ["Ben"]]);
  await toggle("Ben");
  expect([unseenOnes(), button("Ben")]).toEqual([["Ben"], null]);
  // The page hears of its own change.
  await says();
  expect(unseenOnes()).toEqual(["Ben"]);
  await toggle("Ben");
  await press("Ben");
  expect([unseenOnes(), inCore()]).toEqual([[], []]);
});

test("the mark stays when the user leaves, and opening the thread again takes it off", async () => {
  await show([from("Ana"), from("Ben")]);
  await toggle("Ben");
  await press("Ben");
  await leave();
  expect(listed()).toEqual(NEW);
  await open();
  expect([unseenOnes(), inCore()]).toEqual([[], []]);
  await leave();
  expect(listed()).toEqual(OLD);
});

test("a mark shows before core has answered, in the list too, and goes back if core refuses", async () => {
  await show([from("Ana")]);
  const refuse = hold(MESSAGES, refusal);
  await press("Ana");
  expect(unseenOnes()).toEqual(["Ana"]);
  expect(sweep()).toBe(NEW[1]);
  await refuse();
  expect(unseenOnes()).toEqual([]);
  expect(screen.getByRole("alert").textContent).toBe("Couldn’t mark a message as unseen: Kia ora");
  expect(sweep()).toBe(OLD[1]);
  // Trying again takes the notice away.
  await press("Ana");
  expect([unseenOnes(), screen.queryByRole("alert")]).toEqual([["Ana"], null]);
});

test("a thread is unseen until the last of its messages is seen", async () => {
  await show([from("Ana"), from("Ben")]);
  await toggle("Ben");
  await press("Ana");
  await press("Ben");
  // Core never answers these.
  void hold(MESSAGES, refusal);
  await press("Ana");
  expect([unseenOnes(), sweep()]).toEqual([["Ben"], NEW[1]]);
  await press("Ben");
  expect([unseenOnes(), sweep()]).toEqual([[], OLD[1]]);
});

test("the changes to one thread wait for each other, also those to its messages", async () => {
  await show([from("Ana")]);
  const answer = hold(MESSAGES, refusal);
  await press("Ana");
  await press("Ana");
  await click(screen.getByRole("button", { name: "Trash" }));
  expect([world.marks.length, world.changes]).toEqual([1, []]);
  await answer();
  expect(world.marks).toEqual([marks(false, "Ana"), marks(true, "Ana")]);
  expect(world.changes).toEqual([{ id: "kiaora", place: "trash", arrived: 1 }]);
});

test("a fetch from before a mark that comes after core's answer doesn't undo it", async () => {
  await show([from("Ana"), from("Ben")]);
  const before = world.reads.get("kiaora");
  const give = hold(CALL, () => Response.json(before));
  await says();
  await press("Ana");
  await give();
  expect(unseenOnes()).toEqual(["Ana"]);
  await says();
  expect(unseenOnes()).toEqual(["Ana"]);
});

test("opening marks all that had arrived in one change, also those that are folded", async () => {
  await show([from("Ana", unseen), from("Ben", { ...unseen, content: { version: "1" } })]);
  expect(world.changes).toEqual([{ id: "kiaora", seen: true, arrived: 1 }]);
  expect([world.marks, inCore(), unseenOnes()]).toEqual([[], [], []]);
});

test("opening never shows the envelope on what it marks, whatever core gives meanwhile", async () => {
  const shown: unknown[] = [];
  const watcher = new MutationObserver(() =>
    shown.push(...document.querySelectorAll(".message .envelope")),
  );
  watcher.observe(document.body, { subtree: true, childList: true });
  const answer = hold(THREADS, () =>
    Response.json({
      threads: [{ id: "kiaora", thread: thread({ id: "kiaora", seen: true }) }],
    }),
  );
  await show([from("Ana", unseen), from("Ben", unseen)]);
  await says();
  await answer();
  watcher.disconnect();
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(shown).toEqual([]);
});

test("a thread that opens in a tab nobody sees has no envelope, and is marked when somebody looks", async () => {
  const away = vi.spyOn(page, "visibilityState", "get").mockReturnValue("hidden");
  const tab = await show([from("Ana", unseen), from("Eve", suspect)]);
  expect([unseenOnes(), world.marks]).toEqual([["Eve"], []]);
  away.mockRestore();
  await after(tab.comeBack);
  expect([unseenOnes(), world.marks]).toEqual([["Eve"], [marks(true, "Ana")]]);
});

test("suspect messages that are unseen stay so, and the others are marked by themselves", async () => {
  await show([
    from("Ana", unseen),
    from("Eve", suspect),
    from("Ben", unseen),
    from("Mal", suspect),
    from("Old", { suspect: true }),
  ]);
  expect(world.changes).toEqual([]);
  expect(world.marks).toEqual([marks(true, "Ana", "Ben")]);
  expect(unseenOnes()).toEqual(["Mal", "Eve"]);
  expect(button("Eve")?.textContent).toBe("Mark seen");
  await click(within(card("Eve")).getByRole("button", { name: "Show it anyway" }));
  expect([unseenOnes(), button("Eve")?.textContent]).toEqual([["Mal"], "Mark unseen"]);
  await press("Mal");
  expect(world.marks.slice(1)).toEqual([marks(true, "Eve"), marks(true, "Mal")]);
  // It is still hidden behind its warning.
  expect(within(card("Mal")).getByRole("button", { name: "Show it anyway" })).toBeTruthy();
  await leave();
  expect(listed()).toEqual(OLD);
});

test("showing a suspect message that is seen already marks nothing", async () => {
  await show([from("Eve", { suspect: true })]);
  await click(screen.getByRole("button", { name: "Show it anyway" }));
  expect([world.marks, world.changes]).toEqual([[], []]);
});

test("nothing but a suspect message that is unseen leaves nothing to mark", async () => {
  await show([from("Eve", suspect), from("Ana")]);
  expect([world.marks, world.changes, unseenOnes()]).toEqual([[], [], ["Eve"]]);
});

test.each([
  ["here", true],
  ["on another device", false],
])("a new message that was in sight leaves alone a mark made %s", async (_name, isHere) => {
  await show([from("Ana"), from("Ben")]);
  if (isHere) {
    await press("Ana");
  }
  has([from("Cat", unseen), from("Ana", unseen), from("Ben")], {
    lastAt: "2026-12-30T01:00:00Z",
    arrived: 2,
  });
  await says();
  // The new one hasn't been in sight yet, and the notice says that it is there.
  expect(unseenOnes()).toEqual(["Ana"]);
  world.marks.length = 0;
  await after(seeAll);
  expect([world.marks, world.changes]).toEqual([[marks(true, "Cat")], []]);
  expect([unseenOnes(), inCore()]).toEqual([["Ana"], ["Ana"]]);
});

test("a new suspect message has its envelope once it was in sight, and waits for the user", async () => {
  await show([from("Ana")]);
  has([from("Eve", suspect), from("Ana")], { lastAt: "2026-12-30T01:00:00Z", arrived: 2 });
  await says();
  await after(seeAll);
  expect([world.marks, unseenOnes()]).toEqual([[], ["Eve"]]);
});

test("a mark from another device shows, and moves and folds nothing", async () => {
  await show([from("Ana"), from("Ben")]);
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
  const before = unfolded();
  has([from("Ana", unseen), from("Ben", unseen)]);
  await says();
  expect(unseenOnes()).toEqual(["Ben", "Ana"]);
  has([from("Ana"), from("Ben", unseen)]);
  await says();
  expect(unseenOnes()).toEqual(["Ben"]);
  expect(unfolded()).toEqual(before);
  expect(scroll).not.toHaveBeenCalled();
  expect([world.marks, world.changes]).toEqual([[], []]);
});

const olderOnes = () => click(screen.getByRole("button", { name: "Show older messages" }));
const at = (minute: number) => ({ sortAt: `2026-12-30T00:0${minute}:00Z` });

test("with unseen messages on older pages, core says whether the thread is seen", async () => {
  world.most = 1;
  await show([from("Eve", { ...suspect, ...at(9) }), from("Ben", { ...unseen, ...at(8) })]);
  await press("Eve");
  expect([unseenOnes(), sweep()]).toEqual([[], NEW[1]]);
  // Opening couldn't mark these, as it didn't know them.
  await olderOnes();
  expect(world.marks).toEqual([marks(true, "Eve"), marks(true, "Ben")]);
  expect([unseenOnes(), sweep(), inCore()]).toEqual([[], OLD[1], []]);
});

test("older messages that somebody marked unseen since stay so", async () => {
  world.most = 1;
  const [ana, ben] = [from("Ana", { ...unseen, ...at(9) }), from("Ben", { ...unseen, ...at(8) })];
  await show([ana, ben]);
  has([{ ...ana, seen: true }, ben]);
  await olderOnes();
  expect([unseenOnes(), world.marks]).toEqual([["Ben"], []]);
});

const refresh = () => click(screen.getByRole("button", { name: "Refresh" }));

test("Refresh leaves alone what is unseen, and marks only what is new to the app", async () => {
  await show([from("Ana"), from("Ben"), from("Eve", suspect)]);
  await press("Ana");
  world.marks.length = 0;
  // Ben was marked on another device, and the page hasn't heard of it.
  has(
    [
      from("Mal", suspect),
      from("Cat", unseen),
      from("Ana", unseen),
      from("Ben", unseen),
      from("Eve", suspect),
    ],
    { arrived: 3 },
  );
  await refresh();
  expect(unseenOnes()).toEqual(["Eve", "Ben", "Ana", "Mal"]);
  expect([world.marks, world.changes]).toEqual([[marks(true, "Cat")], []]);
  await refresh();
  expect(unseenOnes()).toEqual(["Eve", "Ben", "Ana", "Mal"]);
  expect(world.marks).toHaveLength(1);
  await leave();
  await open();
  expect([unseenOnes(), inCore()]).toEqual([
    ["Eve", "Mal"],
    ["Mal", "Eve"],
  ]);
});

test("Refresh that fails, or is pressed twice, keeps the marks too", async () => {
  await show([from("Ana"), from("Ben")]);
  await press("Ana");
  world.next.set(CALL, () => {
    throw new TypeError("no network");
  });
  await refresh();
  await click(screen.getByRole("button", { name: "Try again" }));
  expect(unseenOnes()).toEqual(["Ana"]);
  const give = hold(CALL, () => Response.json(world.reads.get("kiaora")));
  await refresh();
  await refresh();
  await give();
  await wait(5_000);
  expect([unseenOnes(), inCore(), world.changes]).toEqual([["Ana"], ["Ana"], []]);
});

test("older messages keep their marks after Refresh", async () => {
  world.most = 1;
  await show([from("Eve", { ...suspect, ...at(9) }), from("Ben", { ...unseen, ...at(8) })]);
  await olderOnes();
  await press("Ben");
  await refresh();
  // Then only the newest shows.
  await refresh();
  await olderOnes();
  expect([unseenOnes(), inCore()]).toEqual([
    ["Ben", "Eve"],
    ["Eve", "Ben"],
  ]);
});

const LATER = { lastAt: "2026-12-30T01:00:00Z", arrived: 3 };

test("a new message that the user marks before the newest is in sight stays as they marked it", async () => {
  await show([from("Ana")]);
  has([from("Cat", unseen), from("Ben", unseen), from("Ana")], LATER);
  await says();
  await press("Ben");
  expect([unseenOnes(), button("Ben")?.textContent]).toEqual([["Ben"], "Mark seen"]);
  await after(seeAll);
  expect(world.marks).toEqual([marks(false, "Ben"), marks(true, "Cat")]);
  expect([unseenOnes(), inCore()]).toEqual([["Ben"], ["Ben"]]);
  await leave();
  await open();
  expect([unseenOnes(), inCore()]).toEqual([[], []]);
});

test("a mark on a new message that wasn't in sight holds through Refresh", async () => {
  await show([from("Ana")]);
  has([from("Cat", unseen), from("Ben", unseen), from("Ana")], LATER);
  await says();
  await press("Ben");
  await refresh();
  await refresh();
  expect([unseenOnes(), inCore()]).toEqual([["Ben"], ["Ben"]]);
});

test("a new suspect message can be marked seen before the newest is in sight", async () => {
  await show([from("Ana")]);
  has([from("Cat", unseen), from("Eve", suspect), from("Ana")], LATER);
  await says();
  expect([unseenOnes(), button("Eve")?.textContent]).toEqual([["Eve"], "Mark seen"]);
  await press("Eve");
  await after(seeAll);
  expect(world.marks).toEqual([marks(true, "Eve"), marks(true, "Cat")]);
});

test("Show it anyway, and coming back to the tab, leave alone a mark on another message", async () => {
  const tab = await show([from("Ana"), from("Eve", suspect)]);
  await press("Ana");
  await click(screen.getByRole("button", { name: "Show it anyway" }));
  const away = vi.spyOn(page, "visibilityState", "get").mockReturnValue("hidden");
  await after(tab.comeBack);
  away.mockRestore();
  await after(tab.comeBack);
  await wait(5_000);
  expect([unseenOnes(), inCore()]).toEqual([["Ana"], ["Ana"]]);
});
