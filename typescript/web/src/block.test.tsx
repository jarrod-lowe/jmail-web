import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import { BLOCKED } from "./contacts";
import type { Message } from "./core";
import {
  account,
  contact,
  device,
  message,
  ORIGIN,
  places,
  SAVED,
  services,
  type Tab,
  thread,
} from "./fakes";
import { createSession } from "./session";

/** Blocking whoever sent an email, and the contact that their address belongs to. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const CONTACTS = "/v1/accounts/home/contacts";
const MODIFY = "/v1/accounts/home/threads:modify";
const LIVE = "/madeup-live/changes/home";
const DEALS = "deals".padEnd(26, "a");
const EMAIL = `/threads/home/${DEALS}`;
const WIN = "win@luckyprizes.example";
const DOMAIN = "@luckyprizes.example";
type Person = Message["participants"][number];
const from: Person = { role: "from", kind: "email", value: WIN, name: "Lucky Prizes" };
const sam: Person = { role: "to", kind: "email", value: "sam@example.com" };
const PUTS = "Puts them in your contacts, with the label “Blocked”.";
const SPAM = "Move this conversation to Spam too";
const EVERYONE = "Everyone at luckyprizes.example";

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  world = services();
  world.labels.set("home", [
    { id: BLOCKED, name: "Blocked" },
    { id: "lb_family", name: "Family" },
  ]);
  has({}, message({ participants: [from, sam] }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function has(changes: Parameters<typeof thread>[0], ...messages: Message[]): void {
  const deals = thread({ id: DEALS, subject: "You won", ...changes });
  world.accounts = [account({ id: "home", name: "Home", threads: [deals] })];
  world.reads.set(DEALS, { thread: deals, messages, more: false });
}
const keeps = (...all: ReturnType<typeof contact>[]) => world.contacts.set("home", all);
const settle = () =>
  new Promise((done) => {
    setTimeout(done, 20);
  });
const after = (what: () => unknown) =>
  act(async () => {
    what();
    await settle();
  });
async function open(path = EMAIL): Promise<void> {
  const phone = device((...call) => world.fetch(...call), world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => after(() => fireEvent.click(button(name)));
const choose = (name: string | RegExp) =>
  after(() => fireEvent.click(screen.getByRole("radio", { name })));
const radios = () =>
  screen
    .queryAllByRole<HTMLInputElement>("radio")
    .map((one) => `${one.checked ? "(x)" : "( )"} ${one.closest("label")?.textContent}`);
const dialog = () => screen.queryByRole("dialog");
const title = () => document.querySelector("dialog h2")?.textContent;
/** What the dialog says under who it is for, and the addresses in it. */
const says = () =>
  [...document.querySelectorAll("dialog .gets p, dialog .gets li")].map((one) => one.textContent);
/** The button of the dialog, and not the one on the message, which is behind it. */
const go = () =>
  after(() => fireEvent.click(document.querySelector("dialog .end .btn") ?? document.body));
const acts = () =>
  [...document.querySelectorAll(".addresses .acts button")].map((one) => one.textContent);
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const alerts = () =>
  screen
    .queryAllByRole("alert")
    .map((one) => one.textContent)
    .filter(Boolean);
const where = () => new URL(tab.location.href).pathname;
const asked = () => world.contactChanges;
const moves = () => world.changes.map(({ place }) => place);
const kept = () =>
  (world.contacts.get("home") ?? []).map(({ name, addresses, labels }) => [
    name,
    addresses.map(({ value }) => value).join(" "),
    labels.join(" "),
  ]);
const placeNow = () => world.reads.get(DEALS)?.thread.place;
const gets = () =>
  world.calls.filter(({ method, address }) => method === "GET" && address.endsWith("/contacts"));
const failing = () => new Response(null, { status: 503 });
/** The next two calls to a path get no useful answer, as the app tries twice. */
function fail(path: string): void {
  world.next.set(path, () => {
    world.next.set(path, failing);
    return failing();
  });
}

test("blocking somebody new adds them, and moves the thread to Spam", async () => {
  await open();
  expect(acts()).toEqual(["Block", "Make a rule", "Mark unread"]);
  await press("Block");
  expect(title()).toBe("Block Lucky Prizes");
  expect(radios()).toEqual([`(x) ${WIN}`, `( ) ${EVERYONE}`]);
  expect(document.activeElement).toBe(screen.getAllByRole("radio")[0]);
  expect(says()).toEqual([PUTS]);
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: SPAM }).checked).toBe(true);
  await go();
  expect(dialog()).toBeNull();
  expect(where()).toBe("/");
  expect(kept()).toEqual([["Lucky Prizes", WIN, BLOCKED]]);
  expect(placeNow()).toBe("spam");
  expect(line()).toBe("Blocked “Lucky Prizes”. Moved to Spam: You won");
});

test("one Undo takes both back", async () => {
  await open();
  await press("Block");
  await go();
  await press("Undo");
  expect(kept()).toEqual([]);
  expect(placeNow()).toBe("inbox");
  expect(line()).toBe("Unblocked “Lucky Prizes”. Moved back to Sweep: You won");
  expect(alerts()).toEqual([]);
});

test("without the tick the thread stays, and so does the page", async () => {
  await open();
  await press("Block");
  await after(() => fireEvent.click(screen.getByRole("checkbox", { name: SPAM })));
  await go();
  expect(where()).toBe(EMAIL);
  expect(moves()).toEqual([]);
  expect(line()).toBe("Blocked “Lucky Prizes”");
  expect(acts()[0]).toBe("Unblock");
  await press("Undo");
  expect(line()).toBe("Unblocked “Lucky Prizes”");
  expect(kept()).toEqual([]);
  expect(acts()[0]).toBe("Block");
});

test("a thread in Spam has no tick, and neither has one that core can't move there", async () => {
  has({ place: "spam" }, message({ participants: [from, sam] }));
  await open();
  await press("Block");
  expect(screen.queryByRole("checkbox")).toBeNull();
  await go();
  expect(moves()).toEqual([]);
  expect(line()).toBe("Blocked “Lucky Prizes”");
  cleanup();
  has({}, message({ participants: [from, sam] }));
  keeps();
  const few = places.map((one) => (one.id === "spam" ? { ...one, canMoveTo: false } : one));
  const labels = [{ id: BLOCKED, name: "Blocked" }];
  const accounts = world.accounts.map((one) => ({ ...one, labels }));
  world.next.set("/v1/startup", () => Response.json({ accounts, places: few }));
  await open();
  await press("Block");
  expect(screen.queryByRole("checkbox")).toBeNull();
});

test("everyone at a domain gets a contact without a name", async () => {
  await open();
  await press("Block");
  await choose(EVERYONE);
  expect(says()).toEqual([PUTS]);
  await go();
  expect(kept()).toEqual([[undefined, DOMAIN, BLOCKED]]);
  expect(line()).toBe("Blocked everyone at luckyprizes.example. Moved to Spam: You won");
});

test("a contact that there is gets the label, after the dialog has listed its addresses", async () => {
  keeps(contact("Lucky", [WIN, "lucky@home.example"], { labels: ["lb_family"] }));
  await open();
  await press("Block");
  expect(title()).toBe("Block Lucky");
  expect(radios()[0]).toBe("(x) Both addresses of “Lucky”");
  expect(says()).toEqual([
    "“Lucky” is in your contacts, and gets the label “Blocked”. That is for:",
    WIN,
    "lucky@home.example",
  ]);
  await go();
  expect(asked()).toEqual([["PATCH", "ct_lucky", { labels: ["lb_family", BLOCKED] }]]);
  await press("Undo");
  expect(kept()).toEqual([["Lucky", `${WIN} lucky@home.example`, "lb_family"]]);
});

test("everyone at a domain is their contact too, as that goes before the domain's", async () => {
  keeps(contact("Lucky", [WIN]), contact("Prizes", [DOMAIN, "@prizes.example"]));
  await open();
  await press("Block");
  expect(says()).toEqual(["“Lucky” is in your contacts, and gets the label “Blocked”."]);
  await choose(EVERYONE);
  expect(says()).toEqual([
    "“Prizes” is in your contacts, and gets the label “Blocked”. That is for:",
    EVERYONE,
    "Everyone at prizes.example",
    "“Lucky” has a contact of their own, which gets it too.",
  ]);
  await go();
  expect(kept().map(([, , labels]) => labels)).toEqual([BLOCKED, BLOCKED]);
  expect(line()).toBe("Blocked “Lucky” and “Prizes”. Moved to Spam: You won");
  await press("Undo");
  expect(kept().map(([, , labels]) => labels)).toEqual(["", ""]);
  expect(line()).toBe("Unblocked “Lucky” and “Prizes”. Moved back to Sweep: You won");
});

test("only the address gets a contact of its own beside that of its domain", async () => {
  keeps(contact("Prizes", [DOMAIN]));
  await open();
  await press("Block");
  expect(title()).toBe("Block Lucky Prizes");
  expect(says()).toEqual([PUTS]);
  await go();
  expect(kept()).toContainEqual(["Lucky Prizes", WIN, BLOCKED]);
  expect(kept()).toContainEqual(["Prizes", DOMAIN, ""]);
});

test("it says who else at the domain isn't blocked with it", async () => {
  keeps(
    contact("Ann", ["ann@luckyprizes.example"]),
    contact("News", ["@news.luckyprizes.example"]),
  );
  await open();
  await press("Block");
  await choose(EVERYONE);
  expect(says()).toEqual([
    PUTS,
    "This isn’t for “Ann” and “News”, who have a contact of their own without the label.",
  ]);
});

test("a contact with 9 labels has no room", async () => {
  const full = Array.from({ length: 9 }, (_one, nth) => `lb_${nth}`);
  keeps(contact("Lucky", [WIN], { labels: full }));
  await open();
  await press("Block");
  expect(says().at(-1)).toBe(
    "“Lucky” has 9 labels, and there is no room for another. Take one off first.",
  );
  await go();
  expect(dialog()).not.toBeNull();
  expect(asked()).toEqual([]);
});

test("if nobody was blocked, the dialog says so and the thread stays", async () => {
  await open();
  await press("Block");
  fail(CONTACTS);
  await go();
  await after(() => undefined);
  expect(alerts()).toEqual([
    "Nobody was blocked, and nothing was moved. Couldn’t reach jmail. Try again.",
  ]);
  expect(moves()).toEqual([]);
  expect(where()).toBe(EMAIL);
  await go();
  expect(kept()).toEqual([["Lucky Prizes", WIN, BLOCKED]]);
  expect(placeNow()).toBe("spam");
});

test("closing the dialog doesn't hide that nobody was blocked", async () => {
  await open();
  await press("Block");
  const answer: ((response: Response) => void)[] = [];
  world.next.set(CONTACTS, () => new Promise((done) => answer.push(done)));
  await go();
  expect(document.querySelector("dialog .end .btn")?.textContent).toBe("Blocking…");
  await press("Close");
  await after(() => answer[0]?.(new Response(null, { status: 400 })));
  expect(alerts()).toEqual([
    "Nobody was blocked, and nothing was moved. jmail can’t use this contact as it is.",
  ]);
  expect(line()).toBeUndefined();
  expect(placeNow()).toBe("inbox");
});

test("if only the first of two contacts got the label, it says so, and Undo is for that one", async () => {
  keeps(contact("Lucky", [WIN]), contact("Prizes", [DOMAIN]));
  await open();
  await press("Block");
  await choose(EVERYONE);
  world.next.set(`${CONTACTS}/ct_prizes`, () => new Response(null, { status: 400 }));
  await go();
  expect(line()).toBe("Blocked “Lucky”. Moved to Spam: You won");
  expect(alerts()).toEqual(["“Prizes” wasn’t blocked. jmail can’t use this contact as it is."]);
  await press("Undo");
  expect(asked().slice(2)).toEqual([["PATCH", "ct_lucky", { labels: [] }]]);
  expect(line()).toBe("Unblocked “Lucky”. Moved back to Sweep: You won");
});

test("if the thread didn't move, they are blocked all the same, and Undo is for that", async () => {
  await open();
  await press("Block");
  fail(MODIFY);
  await go();
  await after(() => undefined);
  expect(line()).toBe("Blocked “Lucky Prizes”");
  expect(alerts()).toEqual(["Couldn’t reach jmail to move this: You won"]);
  const before = moves().length;
  await press("Undo");
  expect(kept()).toEqual([]);
  expect(moves()).toHaveLength(before);
  expect(line()).toBe("Unblocked “Lucky Prizes”");
});

test("if Undo moves the thread but they are still blocked, it says both", async () => {
  keeps(contact("Lucky", [WIN]));
  await open();
  await press("Block");
  await go();
  world.next.set(`${CONTACTS}/ct_lucky`, () => new Response(null, { status: 400 }));
  await press("Undo");
  expect(placeNow()).toBe("inbox");
  expect(line()).toBe("Moved back to Sweep: You won");
  expect(alerts()).toEqual(["“Lucky” is still blocked. jmail can’t use this contact as it is."]);
});

test("a thread that ends somewhere else says where, and not why", async () => {
  await open();
  await press("Block");
  const gone = { ...world.reads.get(DEALS)?.thread, place: "archive" };
  world.next.set(MODIFY, () => Response.json({ threads: [{ id: DEALS, thread: gone }] }));
  await go();
  expect(line()).toBe("Blocked “Lucky Prizes”. Moved to Archive: You won");
});

test("Unblock acts at once, and says that they are still a contact", async () => {
  world.labels.set("home", [{ id: BLOCKED, name: "Geblokkeerd" }]);
  keeps(contact("Lucky", [WIN], { labels: [BLOCKED] }));
  await open();
  expect(acts()).toEqual(["Unblock", "Make a rule", "Mark unread"]);
  await press("Unblock");
  expect(kept()).toEqual([["Lucky", WIN, ""]]);
  expect(line()).toBe("Took “Geblokkeerd” off “Lucky”. They’re still in your contacts.");
  expect(acts()[0]).toBe("Block");
  await press("Undo");
  expect(kept()).toEqual([["Lucky", WIN, BLOCKED]]);
  expect(line()).toBe("Put “Geblokkeerd” back on “Lucky”");
  expect(acts()[0]).toBe("Unblock");
});

test.each([
  [
    undefined,
    "Took “Blocked” off everyone at luckyprizes.example. They’re still in your contacts.",
  ],
  [
    "Prizes",
    "Took “Blocked” off “Prizes”, with everyone at luckyprizes.example. They’re still in your contacts.",
  ],
  [
    "Above",
    "Took “Blocked” off “Above”, with everyone at luckyprizes.example. They’re still in your contacts.",
  ],
])("Unblock names the domain, if that is what fits (%s)", async (name, words) => {
  const value = name === "Above" ? "win@mail.luckyprizes.example" : WIN;
  has({}, message({ participants: [{ ...from, value }, sam] }));
  keeps(contact(name, [DOMAIN], { labels: [BLOCKED], id: "ct_prizes" }));
  await open();
  await press("Unblock");
  expect(line()).toBe(words);
});

test("if Unblock fails, it says that they are still blocked", async () => {
  keeps(contact("Lucky", [WIN], { labels: [BLOCKED] }));
  await open();
  fail(`${CONTACTS}/ct_lucky`);
  await press("Unblock");
  await after(() => undefined);
  expect(line()).toBeUndefined();
  expect(alerts()).toEqual(["“Lucky” still has “Blocked”. Couldn’t reach jmail. Try again."]);
  expect(acts()[0]).toBe("Unblock");
});

test("a change that happened without an answer counts as done", async () => {
  keeps(contact("Lucky", [WIN], { labels: [BLOCKED] }));
  await open();
  const path = `${CONTACTS}/ct_lucky`;
  world.next.set(path, () => {
    keeps(contact("Lucky", [WIN]));
    world.next.set(path, failing);
    return failing();
  });
  await press("Unblock");
  await after(() => undefined);
  expect(line()).toBe("Took “Blocked” off “Lucky”. They’re still in your contacts.");
  expect(alerts()).toEqual([]);
});

test("their own contact without the label goes before a blocked domain", async () => {
  keeps(contact("Lucky", [WIN]), contact("Prizes", [DOMAIN], { labels: [BLOCKED] }));
  await open();
  expect(acts()[0]).toBe("Block");
});

test("without the label there is no Block, but the address still opens the contact", async () => {
  world.labels.set("home", [{ id: "lb_own", name: "Blocked" }]);
  await open();
  expect(acts()).toEqual(["Make a rule", "Mark unread"]);
  await press(WIN);
  expect(title()).toBe("Add to contacts");
});

test("a message of the user's own has neither, and a suspect one has both", async () => {
  has({}, message({ direction: "out", participants: [{ ...sam, role: "from" }] }));
  await open();
  expect(acts()).toEqual([]);
  expect(screen.queryByRole("button", { name: "sam@example.com" })).toBeNull();
  cleanup();
  has({}, message({ participants: [from, sam], suspect: true }));
  await open();
  expect(acts()).toEqual(["Block", "Make a rule", "Mark unread"]);
  expect(button(WIN)).toBeTruthy();
});

test("somebody without an email address can't be blocked", async () => {
  has({}, message({ participants: [{ ...from, kind: "phone", value: "555" }, sam] }));
  await open();
  expect(acts()).toEqual(["Make a rule", "Mark unread"]);
  expect(screen.queryByRole("button", { name: "555" })).toBeNull();
});

test("the thread doesn't wait for the contacts, and says nothing if they can't be got", async () => {
  fail(CONTACTS);
  await open();
  await after(() => undefined);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("You won");
  expect(acts()).toEqual(["Make a rule", "Mark unread"]);
  expect(screen.queryByRole("button", { name: WIN })).toBeNull();
  expect(document.querySelector(".addresses")?.textContent).toContain(WIN);
  expect(alerts()).toEqual([]);
});

test("the contacts are got once, and again when they may have changed", async () => {
  world.live.works = true;
  await open();
  await after(() => undefined);
  // Once for the thread, and once as the page begins to hear of changes.
  expect(gets()).toHaveLength(2);
  await after(() => world.live.publish(LIVE, `{"threads":["${DEALS}"]}`));
  expect(gets()).toHaveLength(2);
  keeps(contact("Lucky", [WIN], { labels: [BLOCKED] }));
  await after(() => world.live.publish(LIVE, '{"threads":[]}'));
  expect(gets()).toHaveLength(3);
  expect(acts()[0]).toBe("Unblock");
});

test("contacts that may have changed while a list showed are got with the next thread", async () => {
  world.live.works = true;
  await open();
  await after(() => undefined);
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Sweep" })));
  await after(() => world.live.publish(LIVE, '{"threads":[]}'));
  expect(gets()).toHaveLength(2);
  await after(() => fireEvent.click(screen.getByRole("link", { name: /You won/ })));
  expect(gets()).toHaveLength(3);
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Sweep" })));
  await after(() => fireEvent.click(screen.getByRole("link", { name: /You won/ })));
  expect(gets()).toHaveLength(3);
});

test("the address adds a contact that is filled in, which Block then knows", async () => {
  await open();
  button(WIN).focus();
  await press(WIN);
  expect(title()).toBe("Add to contacts");
  expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Lucky Prizes");
  await after(() => fireEvent.click(screen.getByRole("checkbox", { name: "Blocked" })));
  await press("Save");
  expect(kept()).toEqual([["Lucky Prizes", WIN, BLOCKED]]);
  expect(line()).toBe("Added “Lucky Prizes” to your contacts");
  expect(acts()[0]).toBe("Unblock");
  expect(document.activeElement).toBe(button(WIN));
});

test("the address opens the contact that fits, also that of a domain", async () => {
  keeps(contact("Prizes", [DOMAIN]));
  await open();
  await press(WIN);
  expect(title()).toBe("Prizes");
  await after(() => fireEvent.click(screen.getByRole("checkbox", { name: "Family" })));
  await press("Save");
  expect(asked()).toEqual([["PATCH", "ct_prizes", { labels: ["lb_family"] }]]);
});

test("a new label name shows in the dialog, and nothing in it speaks of rules", async () => {
  world.labels.set("home", [{ id: BLOCKED, name: "Geblokkeerd" }]);
  await open();
  await press("Block");
  expect(says()).toEqual(["Puts them in your contacts, with the label “Geblokkeerd”."]);
  expect(dialog()?.textContent).not.toMatch(/rule/i);
});
