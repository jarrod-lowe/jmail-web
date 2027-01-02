import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import { BLOCKED } from "./contacts";
import { account, contact, device, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** The page of the contacts. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const CONTACTS = "/v1/accounts/home/contacts";
const AROHA = `${CONTACTS}/ct_aroha`;
const LIVE = "/madeup-live/changes/home";

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  world = services();
  world.accounts = [account({ id: "home", name: "Home", threads: [thread({ id: "kiaora" })] })];
  world.labels.set("home", [
    { id: BLOCKED, name: "Blocked" },
    { id: "lb_family", name: "Family" },
    { id: "lb_orders", name: "Orders" },
  ]);
  world.contacts.set("home", [
    contact("Aroha", ["aroha@fernbank.example", "aroha@work.example"], { labels: ["lb_family"] }),
    contact(undefined, ["@megadeals.example"], { id: "ct_deals", labels: [BLOCKED] }),
    contact("Harbour Books", ["@harbourbooks.example"]),
  ]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = () =>
  new Promise((done) => {
    setTimeout(done, 20);
  });
const after = (what: () => unknown) =>
  act(async () => {
    what();
    await settle();
  });
async function open(path = "/contacts"): Promise<void> {
  // A test can change it later.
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
const type = (label: string, value: string) =>
  after(() => fireEvent.change(screen.getByLabelText(label), { target: { value } }));
const tick = (name: string) => after(() => fireEvent.click(screen.getByRole("checkbox", { name })));
const ticked = () =>
  screen
    .getAllByRole("checkbox", { checked: true })
    .map((one) => one.closest("label")?.textContent);
const where = () => new URL(tab.location.href).pathname;
const dialog = () => screen.queryByRole("dialog");
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
/** Each list of contacts, as its rows read. */
const rows = (within_: ParentNode = document) =>
  [...within_.querySelectorAll("main .people")].map((list) =>
    [...list.querySelectorAll(".about")].map((one) =>
      [...one.children].map((part) => part.textContent).join(" | "),
    ),
  );
const names = () => rows().map((list) => list.map((row) => row.split(" | ")[0]));
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const alerts = () =>
  screen
    .queryAllByRole("alert")
    .map((one) => one.textContent)
    .filter(Boolean);
const asked = () => world.contactChanges;
const gets = () =>
  world.calls.filter(({ method, address }) => method === "GET" && address.endsWith("/contacts"));
const kept = () => world.contacts.get("home") ?? [];
const email = (value: string) => ({ kind: "email", value });
const failing = () => new Response(null, { status: 503 });
/** The next two calls to a path get no useful answer, as the app tries twice. `first` is what core does all the same. */
function fail(path: string, ...first: (() => void)[]): void {
  world.next.set(path, () => {
    first.forEach((one) => one());
    world.next.set(path, failing);
    return failing();
  });
}

test("the menu leads to the contacts, in core's order, with the blocked ones apart", async () => {
  await open("/");
  expect(gets()).toHaveLength(0);
  await press("Menu");
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Contacts" })));
  expect(where()).toBe("/contacts");
  const title = screen.getByRole("heading", { level: 1 });
  expect(title.textContent).toBe("Contacts");
  expect(document.activeElement).toBe(title);
  expect(rows()).toEqual([
    [
      "Aroha | aroha@fernbank.example, aroha@work.example",
      "Harbour Books | Everyone at harbourbooks.example",
    ],
    ["Everyone at megadeals.example"],
  ]);
  expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Blocked");
  expect(within(button(/^Aroha/)).getByText("Family")).toBeTruthy();
  await press("Menu");
  const links = ["Rules", "Contacts"].map((name) => screen.getByRole("link", { name }));
  expect(links.map((one) => one.getAttribute("aria-current"))).toEqual([null, "page"]);
});

test("the way back leads to the list", async () => {
  await open("/");
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Waiting" })));
  await press("Menu");
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Contacts" })));
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Listen" })));
  expect(where()).toBe("/waiting/listen");
});

test("the list of blocked ones has the label's present name", async () => {
  world.labels.set("home", [{ id: BLOCKED, name: "Geblokkeerd" }]);
  await open();
  expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Geblokkeerd");
});

test("without that label there is one list, whatever another is called", async () => {
  world.labels.set("home", [{ id: "lb_mine", name: "Blocked" }]);
  await open();
  expect(names()).toEqual([["Aroha", "Everyone at megadeals.example", "Harbour Books"]]);
  expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
});

test("an account without contacts says so", async () => {
  world.contacts.clear();
  await open();
  expect(screen.getByText("You have no contacts yet.")).toBeTruthy();
  expect(button("Add a contact")).toBeTruthy();
});

test("several accounts each have their own, and one that fails hides nothing of the others", async () => {
  world.accounts = [...world.accounts, account({ id: "club", name: "Club" })];
  world.contacts.set("club", [contact("Theo", ["theo@ridgeline.example"])]);
  world.next.set(CONTACTS, failing);
  await open();
  const home = screen.getByRole("region", { name: "Home" });
  expect(within(home).getByRole("alert").textContent).toContain(
    "Couldn’t get the contacts of Home.",
  );
  expect(rows(screen.getByRole("region", { name: "Club" }))).toEqual([]);
  expect(names()).toEqual([["Theo"]]);
  await press("Try again");
  expect(names()).toEqual([
    ["Aroha", "Harbour Books"],
    ["Everyone at megadeals.example"],
    ["Theo"],
  ]);
});

test("Refresh gets them again, and if that fails they stay", async () => {
  await open();
  world.contacts.set("home", [contact("Theo", ["theo@ridgeline.example"])]);
  await press("Refresh");
  expect(names()).toEqual([["Theo"]]);
  world.next.set(CONTACTS, failing);
  await press("Refresh");
  expect(names()).toEqual([["Theo"]]);
  expect(alerts()).toEqual(["Couldn’t refresh. These are the contacts as they were."]);
});

test("they are fetched again when something other than threads changed, but only while they show", async () => {
  world.live.works = true;
  await open();
  const before = gets().length;
  await after(() => world.live.publish(LIVE, '{"threads":["kiaora"]}'));
  expect(gets()).toHaveLength(before);
  world.contacts.set("home", [contact("Theo", ["theo@ridgeline.example"])]);
  await after(() => world.live.publish(LIVE, '{"threads":[]}'));
  expect(names()).toEqual([["Theo"]]);
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Now" })));
  const left = gets().length;
  await after(() => world.live.publish(LIVE, '{"threads":[]}'));
  expect(gets()).toHaveLength(left);
});

test("a change that comes while they are being fetched gets them once more", async () => {
  world.live.works = true;
  await open();
  const before = gets().length;
  let give: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(CONTACTS, async () => {
    await wait;
    return Response.json({ contacts: [] });
  });
  const say = () => world.live.publish(LIVE, '{"threads":[]}');
  await after(say);
  await after(() => {
    say();
    say();
  });
  await after(() => give?.());
  expect(gets()).toHaveLength(before + 2);
  expect(names()).toHaveLength(2);
});

test("a contact opens to change it, and only what changed goes to core", async () => {
  await open();
  await press(/^Aroha/);
  expect(screen.getByRole("dialog", { name: "Aroha" })).toBeTruthy();
  expect(where()).toBe("/contacts");
  expect(screen.getByText("For your rules to go by. They aren’t put on mail.")).toBeTruthy();
  expect(field("Name")).toBe("Aroha");
  expect(ticked()).toEqual(["Family"]);
  await type("Name", "  Aroha   Kingi ");
  expect(asked()).toEqual([]);
  await press("Save");
  expect(asked()).toEqual([["PATCH", "ct_aroha", { name: "Aroha Kingi" }]]);
  expect(dialog()).toBeNull();
  expect(names()[0]).toEqual(["Aroha Kingi", "Harbour Books"]);
  expect(line()).toBe("Saved “Aroha Kingi”");
  expect(document.activeElement).toBe(button(/^Aroha Kingi/));
  await press("Undo");
  expect(asked().at(-1)).toEqual(["PATCH", "ct_aroha", { name: "Aroha" }]);
  expect(line()).toBe("Changed “Aroha” back");
  expect(names()[0]).toEqual(["Aroha", "Harbour Books"]);
});

test("saving what didn't change asks core for nothing", async () => {
  await open();
  await press(/^Aroha/);
  await press("Save");
  expect(asked()).toEqual([]);
  expect(dialog()).toBeNull();
  expect(line()).toBeUndefined();
});

test("closing throws away what was typed", async () => {
  await open();
  button(/^Aroha/).focus();
  await press(/^Aroha/);
  await type("Name", "Someone else");
  await press("Close");
  expect(asked()).toEqual([]);
  expect(document.activeElement).toBe(button(/^Aroha/));
  await press(/^Aroha/);
  expect(field("Name")).toBe("Aroha");
});

test("addresses can be removed and added, and one that is only typed counts too", async () => {
  await open();
  await press(/^Aroha/);
  await press("Remove: aroha@work.example");
  expect(document.activeElement).toBe(button("Remove: aroha@fernbank.example"));
  await type("Add an address", " @kingi.example ");
  await press("Add");
  expect(button("Remove: Everyone at kingi.example")).toBeTruthy();
  expect(field("Add an address")).toBe("");
  // It is there already.
  await type("Add an address", "AROHA@fernbank.example");
  await press("Add");
  expect(screen.getAllByRole("button", { name: /^Remove/ })).toHaveLength(2);
  await type("Add an address", "aroha@home.example");
  await press("Save");
  const addresses = ["aroha@fernbank.example", "@kingi.example", "aroha@home.example"].map(email);
  expect(asked()).toEqual([["PATCH", "ct_aroha", { addresses }]]);
  await press("Undo");
  expect(asked().at(-1)?.[2]).toEqual({
    addresses: ["aroha@fernbank.example", "aroha@work.example"].map(email),
  });
});

test("what isn't an address, and too many of them, is said at their field", async () => {
  await open();
  await press("Add a contact");
  await press("Save");
  expect(alerts()).toEqual(["A contact needs at least one address."]);
  expect(document.activeElement).toBe(screen.getByLabelText("Add an address"));
  await type("Add an address", "aroha");
  expect(alerts()).toEqual([]);
  await press("Add");
  expect(alerts()).toEqual([
    "An address has an @ in it. For everyone at a domain, type @shop.example.",
  ]);
  for (let nth = 0; nth < 10; nth += 1) {
    await type("Add an address", `aroha${nth}@work.example`);
    await press("Add");
  }
  await type("Add an address", "aroha@home.example");
  await press("Save");
  expect(alerts()).toEqual(["A contact can have up to 10 addresses. Remove one first."]);
  expect(field("Add an address")).toBe("aroha@home.example");
  expect(asked()).toEqual([]);
});

test("a name can't be too long", async () => {
  await open();
  await press(/^Aroha/);
  await type("Name", "🌱".repeat(101));
  await press("Save");
  expect(alerts()).toEqual(["A name can have up to 100 characters."]);
  expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  await type("Name", "🌱".repeat(100));
  await press("Save");
  expect(asked()).toHaveLength(1);
});

test("a name can go, and then the first address is the title", async () => {
  await open();
  await press(/^Harbour/);
  await type("Name", " ");
  await press("Save");
  expect(asked()).toEqual([["PATCH", "ct_harbourbooks", { name: "" }]]);
  expect(names()[0]).toContain("Everyone at harbourbooks.example");
});

test("a deleted label stays on a contact, counts, and never shows", async () => {
  const more = Array.from({ length: 8 }, (_, nth) => ({
    id: `lb_more${nth}`,
    name: `More ${nth}`,
  }));
  world.labels.set("home", [...(world.labels.get("home") ?? []), ...more]);
  const labels = ["lb_gone", ...more.slice(0, 7).map(({ id }) => id)];
  world.contacts.set("home", [contact("Aroha", ["aroha@fernbank.example"], { labels })]);
  await open();
  await press(/^Aroha/);
  expect(screen.queryByText("lb_gone")).toBeNull();
  await tick("Family");
  await tick("Orders");
  expect(alerts()).toEqual([
    "A contact can have up to 9 labels. Take one off first. One that you deleted still counts.",
  ]);
  expect(ticked()).not.toContain("Orders");
  await tick("More 0");
  expect(alerts()).toEqual([]);
  await press("Save");
  const sent = ["lb_gone", ...more.slice(1, 7).map(({ id }) => id), "lb_family"];
  expect(asked()).toEqual([["PATCH", "ct_aroha", { labels: sent }]]);
});

test("the blocked label moves a contact to the other list, and the focus goes with it", async () => {
  await open();
  await press(/^Harbour/);
  await tick("Blocked");
  await press("Save");
  expect(names()).toEqual([["Aroha"], ["Everyone at megadeals.example", "Harbour Books"]]);
  expect(document.activeElement).toBe(button(/^Harbour/));
});

test("undo doesn't put back a label that was deleted since", async () => {
  await open();
  await press(/^Aroha/);
  await tick("Family");
  await tick("Orders");
  await press("Save");
  world.labels.set("home", [{ id: "lb_orders", name: "Orders" }]);
  await press("Refresh");
  await press("Undo");
  expect(asked().at(-1)).toEqual(["PATCH", "ct_aroha", { labels: [] }]);
  expect(alerts()).toEqual([]);
});

test("a contact can be added, and taken out again", async () => {
  await open();
  await press("Add a contact");
  expect(screen.getByRole("dialog", { name: "Add a contact" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  await type("Name", "Bea");
  await type("Add an address", "bea@ridgeline.example");
  await tick("Orders");
  await press("Save");
  const sent = { name: "Bea", addresses: [email("bea@ridgeline.example")], labels: ["lb_orders"] };
  expect(asked()).toEqual([["POST", undefined, sent]]);
  expect(names()[0]).toEqual(["Aroha", "Bea", "Harbour Books"]);
  expect(line()).toBe("Added “Bea” to your contacts");
  expect(document.activeElement).toBe(button(/^Bea/));
  await press("Undo");
  expect(asked().at(-1)?.slice(0, 2)).toEqual(["DELETE", "ct_made1"]);
  expect(names()[0]).toEqual(["Aroha", "Harbour Books"]);
  expect(line()).toBe("Took “Bea” out of your contacts again");
});

test("an address that another contact has is refused with that one's name, and what was typed stays", async () => {
  await open();
  await press("Add a contact");
  await type("Name", "Bea");
  await type("Add an address", "bea@ridgeline.example");
  await press("Add");
  await type("Add an address", "aroha@work.example");
  // It came on another device just now.
  world.contacts.set("home", [contact("Mere", ["aroha@work.example"])]);
  await press("Save");
  expect(alerts()).toEqual(["“Mere” has aroha@work.example already."]);
  expect(document.activeElement).toBe(screen.getByLabelText("Add an address"));
  expect(field("Name")).toBe("Bea");
  expect(field("Add an address")).toBe("aroha@work.example");
  expect(line()).toBeUndefined();
  await type("Add an address", "");
  expect(alerts()).toEqual([]);
  await press("Save");
  expect(names()[0]).toEqual(["Bea", "Mere"]);
});

test("a contact with no name has its address, and core says so", async () => {
  await open();
  await press(/^Aroha/);
  await type("Add an address", "@megadeals.example");
  await press("Save");
  expect(alerts()).toEqual(["Another contact has everyone at megadeals.example already."]);
});

test("an address that core can't use is named", async () => {
  await open();
  await press(/^Aroha/);
  await type("Add an address", "a@b@c");
  await press("Save");
  expect(alerts()).toEqual(["jmail can’t use the address a@b@c."]);
});

test("without an answer, the same contact is added with the same key", async () => {
  await open();
  await press("Add a contact");
  await type("Add an address", "bea@ridgeline.example");
  fail(CONTACTS);
  await press("Save");
  expect(alerts()).toEqual(["Couldn’t reach jmail. Try again."]);
  world.next.delete(CONTACTS);
  await press("Save");
  expect(dialog()).toBeNull();
  const made = world.calls.filter(({ method }) => method === "POST");
  expect(made.filter(({ address }) => address.endsWith("/contacts"))).toHaveLength(3);
  expect([...world.contactKeys.keys()]).toHaveLength(1);
});

test("if the dialog was closed meanwhile, a line says what went wrong", async () => {
  await open();
  await press(/^Aroha/);
  await type("Name", "Bea");
  let give: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(AROHA, async () => {
    await wait;
    return new Response(null, { status: 404 });
  });
  await press("Save");
  expect(button("Saving…").getAttribute("aria-disabled")).toBe("true");
  await press("Saving…");
  expect(asked()).toHaveLength(1);
  await press("Close");
  await after(() => give?.());
  expect(alerts()).toEqual(["“Aroha” wasn’t saved. That contact isn’t there any more."]);
});

test("Delete acts at once, and Undo adds the contact again", async () => {
  await open();
  await press(/^Aroha/);
  await press("Delete");
  expect(dialog()).toBeNull();
  expect(asked()).toEqual([["DELETE", "ct_aroha", {}]]);
  expect(names()[0]).toEqual(["Harbour Books"]);
  expect(line()).toBe("Deleted “Aroha” from your contacts");
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  world.labels.set("home", [{ id: BLOCKED, name: "Blocked" }]);
  await press("Refresh");
  await press("Undo");
  const addresses = ["aroha@fernbank.example", "aroha@work.example"].map(email);
  expect(asked().at(-1)).toEqual(["POST", undefined, { name: "Aroha", addresses, labels: [] }]);
  expect(names()[0]).toEqual(["Aroha", "Harbour Books"]);
  expect(line()).toBe("Brought back “Aroha”");
});

test("Undo brings back the contact as core had it, if another device had changed it", async () => {
  await open();
  world.contacts.set("home", [contact("Aroha", ["aroha@home.example"])]);
  await press(/^Aroha/);
  await press("Delete");
  await press("Undo");
  expect(kept().map(({ addresses }) => addresses)).toEqual([[email("aroha@home.example")]]);
});

test("a deletion that core doesn't do brings the contact back, and says so", async () => {
  await open();
  await press(/^Aroha/);
  fail(AROHA);
  await press("Delete");
  expect(names()[0]).toEqual(["Aroha", "Harbour Books"]);
  expect(alerts()).toEqual(["“Aroha” wasn’t deleted. Couldn’t reach jmail. Try again."]);
  expect(line()).toBeUndefined();
});

test("a deletion without an answer that core did all the same is done", async () => {
  await open();
  await press(/^Aroha/);
  fail(AROHA, () => world.contacts.set("home", kept().slice(1)));
  await press("Delete");
  expect(names()[0]).toEqual(["Harbour Books"]);
  expect(line()).toBe("Deleted “Aroha” from your contacts");
});

test("Undo can be pressed again if the contact couldn't be brought back", async () => {
  await open();
  await press(/^Aroha/);
  await press("Delete");
  fail(CONTACTS);
  await press("Undo");
  expect(alerts()).toEqual(["“Aroha” wasn’t brought back. Couldn’t reach jmail. Try again."]);
  world.next.delete(CONTACTS);
  await press("Undo");
  expect(names()[0]).toEqual(["Aroha", "Harbour Books"]);
  expect(alerts()).toEqual([]);
});

test("nothing of the contacts is kept on the device, or after a log out", async () => {
  await open();
  await press(/^Aroha/);
  await press("Delete");
  const stored = ["jmail.login", "jmail.searches"].map(
    (key) => `${tab.localStorage.getItem(key)}${tab.sessionStorage.getItem(key)}`,
  );
  expect(stored.join("") + tab.sessionStorage.all()).not.toContain("example");
  await press("Menu");
  await press("Log out");
  expect(document.body.textContent).not.toContain("Aroha");
  expect(where()).toBe("/");
});
