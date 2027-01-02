import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Thread } from "./core";
import { account, device, message, on, ORIGIN, SAVED, services, type Tab, thread } from "./fakes";
import { createSession } from "./session";

/** The user's own labels, and the flag. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const HOME = "/v1/accounts/home";
const at = (minute: number) => `2026-12-30T00:${String(minute).padStart(2, "0")}:00Z`;
const HOUSE = { id: "lb_house", name: "House" };
const MONEY = { id: "lb_money", name: "Money" };
const CAMPING = { id: "lb_camping", name: "Camping" };

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  world = services();
  world.labels.set("home", [HOUSE, MONEY, CAMPING]);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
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

const bill = (more: Partial<Thread> = {}) =>
  thread({ id: "bill", subject: "Bill", lastAt: at(8), arrived: 8, ...on("lb_house"), ...more });
const tent = (more: Partial<Thread> = {}) =>
  thread({ id: "tent", subject: "Tent", lastAt: at(7), arrived: 7, ...more });
const claim = (more: Partial<Thread> = {}) =>
  thread({
    id: "claim",
    subject: "Claim",
    lastAt: at(5),
    arrived: 5,
    place: "desk",
    ...on("lb_house", "flagged"),
    ...more,
  });

async function open(
  path = "/",
  sweep: Thread[] = [bill(), tent()],
  elsewhere: Thread[] = [claim()],
): Promise<void> {
  world.accounts = [account({ id: "home", name: "Home", threads: sweep })];
  world.elsewhere.set("home", elsewhere);
  for (const one of [...sweep, ...elsewhere]) {
    world.reads.set(one.id, { thread: one, messages: [message()], more: false });
  }
  await start(path);
}
async function start(path: string): Promise<void> {
  const phone = device(world.fetch, world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  const session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => after(() => fireEvent.click(button(name)));
const follow = (name: RegExp) => after(() => fireEvent.click(screen.getByRole("link", { name })));
const type = (name: string, value: string) =>
  after(() => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } }));
const enter = (name: string) =>
  after(() => {
    const form = screen.getByRole("textbox", { name }).closest("form");
    fireEvent.submit(form ?? document.body);
  });
const FIND = "Find a label, or type a new one";
const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
const tick = (name: string) => after(() => fireEvent.click(box(name)));
const boxes = () =>
  screen
    .getAllByRole<HTMLInputElement>("checkbox")
    .map((one) => `${one.parentElement?.textContent ?? ""}${one.checked ? " ✓" : ""}`);
const dialog = () => screen.queryByRole("dialog");
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const cards = () =>
  screen
    .queryAllByRole("button", { name: /^Move: / })
    .map((one) => one.getAttribute("aria-label")?.slice(6));
const labelsOf = (subject: string) =>
  [
    ...screen.getByRole("link", { name: new RegExp(subject) }).querySelectorAll(".where .label"),
  ].map((one) => one.textContent);
const own = () => [...document.querySelectorAll(".on .label")].map((one) => one.textContent);
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const alerts = () =>
  screen
    .queryAllByRole("alert")
    .map((one) => one.textContent)
    .filter(Boolean);
const where = () => new URL(tab.location.href).pathname;
const isFlagged = () => button("Flagged").getAttribute("aria-pressed");
const rows = () =>
  [...document.querySelectorAll(".manage .open")].map((one) =>
    [...one.children]
      .map(({ textContent }) => textContent)
      .join(" ")
      .trim(),
  );
const menu = () => [...document.querySelectorAll(".panel a")].map((one) => one.textContent);
/** What was sent of the last change to threads. */
const sent = () => world.changes.at(-1);

/** The answer to the next call of a path comes when the test says. */
function later(path: string, answer?: () => Response) {
  let give: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(path, async () => {
    await wait;
    return answer?.() ?? new Response(null, { status: 418 });
  });
  return () => after(() => give?.());
}
const refusal = (status: number, kind: string, ...names: string[]) =>
  Response.json(
    { error: { kind, fields: names.map((name) => ({ in: "body", name })) } },
    { status },
  );

const BILL = "/threads/home/bill";
const LABEL = "/everything/label/lb_house";

test("the flag goes on and off at once, and Flagged has the thread", async () => {
  await open(BILL);
  expect(isFlagged()).toBe("false");
  const answer = later(`${HOME}/threads:modify`, () =>
    Response.json({ threads: [{ id: "bill", thread: bill(on("flagged", "lb_house")) }] }),
  );
  await press("Flagged");
  expect([isFlagged(), button("Flagged").textContent]).toEqual(["true", "Flagged"]);
  await answer();
  expect(isFlagged()).toBe("true");
  expect(sent()).toEqual({ id: "bill", putOn: ["flagged"], arrived: 8 });
  await press("Flagged");
  expect(sent()).toEqual({ id: "bill", takeOff: ["flagged"], arrived: 8 });
  expect([isFlagged(), button("Flagged").textContent]).toEqual(["false", "Flag"]);
});

test("Flagged has the flagged threads", async () => {
  await open("/everything/flagged");
  expect([title(), cards()]).toEqual(["Flagged", ["Claim"]]);
});

test("a flag that core refuses goes back, and says so", async () => {
  await open(BILL);
  world.next.set(`${HOME}/threads:modify`, () => new Response(null, { status: 429 }));
  await press("Flagged");
  expect(isFlagged()).toBe("false");
  expect(alerts()).toEqual(["Couldn’t flag this: Bill"]);
});

test("the labels of a thread can be ticked, and take effect together when the dialog closes", async () => {
  await open(BILL);
  expect(own()).toEqual(["House"]);
  await press("Label");
  expect(within(dialog() ?? document.body).getByRole("heading").textContent).toBe("Labels");
  expect(boxes()).toEqual(["Camping", "House ✓", "Money"]);
  await tick("Money");
  await tick("Camping");
  expect(world.changes).toEqual([]);
  expect(own()).toEqual(["House"]);
  await press("Done");
  expect(dialog()).toBeNull();
  expect(sent()).toEqual({ id: "bill", putOn: ["lb_camping", "lb_money"], arrived: 8 });
  expect(own()).toEqual(["Camping", "House", "Money"]);
  expect(line()).toBe("Labelled Camping and Money");
  await press("Undo");
  expect(sent()).toEqual({ id: "bill", takeOff: ["lb_camping", "lb_money"], arrived: 8 });
  expect(own()).toEqual(["House"]);
  expect(line()).toBe("Taken off: Camping and Money");
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

test("taking off, and both together, say so", async () => {
  await open(BILL);
  await press("Label");
  await tick("House");
  await press("Done");
  expect([line(), own()]).toEqual(["Taken off: House", []]);
  await press("Undo");
  expect(own()).toEqual(["House"]);
  await press("Label");
  await tick("House");
  await tick("Money");
  await press("Done");
  expect([line(), own()]).toEqual(["Labels changed", ["Money"]]);
});

test("a dialog in which nothing changed does nothing", async () => {
  await open(BILL);
  await press("Label");
  await tick("House");
  await tick("House");
  await press("Close");
  expect([world.changes, line()]).toEqual([[], undefined]);
});

test("the focus goes back to where it was, and Escape closes the dialog like Done", async () => {
  await open(BILL);
  button("Label").focus();
  await press("Label");
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: FIND }));
  await tick("Money");
  await after(() => dialog()?.dispatchEvent(new Event("cancel", { cancelable: true })));
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(button("Label"));
  expect(own()).toEqual(["House", "Money"]);
});

test("Back leaves the thread with its dialog, and the ticks count", async () => {
  await open();
  await follow(/Tent/);
  await press("Label");
  await tick("Money");
  await after(tab.history.back);
  expect(dialog()).toBeNull();
  expect(cards()).toEqual(["Bill", "Tent"]);
  expect(labelsOf("Tent")).toEqual(["Money"]);
});

test("a dialog that was left with Back doesn't open again with its page", async () => {
  await open();
  await follow(/Tent/);
  await press("Label");
  await after(tab.history.back);
  await follow(/Tent/);
  expect(title()).toBe("Tent");
  expect(dialog()).toBeNull();
});

test("typing finds labels, and offers to make one if none has the name", async () => {
  await open(BILL);
  await press("Label");
  await type(FIND, "m");
  expect(boxes()).toEqual(["Camping", "Money"]);
  expect(button(/^Create “\s*m\s*”$/)).toBeTruthy();
  await type(FIND, " MONEY ");
  expect(screen.queryByRole("button", { name: /Create/ })).toBeNull();
  await enter(FIND);
  expect(boxes()).toEqual(["Camping", "House ✓", "Money ✓"]);
  await type(FIND, "desk");
  expect(screen.queryByRole("button", { name: /Create/ })).toBeNull();
  expect(screen.getByText("“Desk” is a place, so a label can’t have that name.")).toBeTruthy();
});

test("a new label shows at once, is made when the dialog closes, and then goes on the thread", async () => {
  await open(BILL);
  await press("Label");
  await type(FIND, "  Big   garden ");
  await press(/^Create “\s*Big garden\s*”$/);
  expect(boxes()).toEqual(["Big garden ✓", "Camping", "House ✓", "Money"]);
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: FIND }));
  expect(world.labelChanges).toEqual([]);
  const made = later(`${HOME}/labels`, () => {
    world.labels.set("home", [HOUSE, MONEY, CAMPING, { id: "lb_garden", name: "Big garden" }]);
    return Response.json({ id: "lb_garden", name: "Big garden", total: 0, unseen: 0 });
  });
  await press("Done");
  expect(own()).toEqual(["Big garden", "House"]);
  expect(line()).toBe("Labelled Big garden");
  // Core can't know the label that isn't made yet.
  expect(world.changes).toEqual([]);
  await made();
  expect(world.labelChanges).toEqual([["POST", undefined, "Big garden"]]);
  expect(sent()).toEqual({ id: "bill", putOn: ["lb_garden"], arrived: 8 });
  expect(own()).toEqual(["Big garden", "House"]);
  await press("Undo");
  expect(sent()).toEqual({ id: "bill", takeOff: ["lb_garden"], arrived: 8 });
  expect(own()).toEqual(["House"]);
});

test("a new label whose undo comes before core has made it is taken off again", async () => {
  await open(BILL);
  await press("Label");
  await type(FIND, "Garden");
  await enter(FIND);
  const made = later(`${HOME}/labels`, () => {
    world.labels.set("home", [HOUSE, { id: "lb_garden", name: "Garden" }]);
    return Response.json({ id: "lb_garden", name: "Garden", total: 0, unseen: 0 });
  });
  await press("Done");
  await press("Undo");
  expect(own()).toEqual(["House"]);
  await made();
  expect(world.changes.map(({ putOn, takeOff }) => [putOn, takeOff])).toEqual([
    [["lb_garden"], undefined],
    [undefined, ["lb_garden"]],
  ]);
  expect(own()).toEqual(["House"]);
});

test("if core refuses a new label, the others still go on, and the reason shows", async () => {
  await open(BILL);
  await press("Label");
  await type(FIND, "Garden");
  await enter(FIND);
  await tick("Money");
  world.next.set(`${HOME}/labels`, () => refusal(409, "overQuota"));
  await press("Done");
  expect(sent()).toEqual({ id: "bill", putOn: ["lb_money"], arrived: 8 });
  expect([own(), line()]).toEqual([["House", "Money"], "Labelled Money"]);
  expect(alerts()).toEqual(["You can have up to 200 labels, and for now deleted ones count too."]);
});

test("if core refuses the only new label, nothing is sent and nothing is said to be done", async () => {
  await open(BILL);
  await press("Label");
  await type(FIND, "Garden");
  await enter(FIND);
  world.next.set(`${HOME}/labels`, () => refusal(409, "conflict", "/name"));
  await press("Done");
  expect([world.changes, own(), line()]).toEqual([[], ["House"], undefined]);
  expect(alerts()).toEqual(["You already have a label called “Garden”."]);
});

test.each<[string, () => Response, string]>([
  [
    "it would have too many",
    () => Response.json({ threads: [{ id: "bill", thread: bill(), problem: "tooManyLabels" }] }),
    "A thread can have up to 9 labels, so nothing was changed on this: Bill",
  ],
  [
    "it is gone",
    () => Response.json({ threads: [{ id: "bill", problem: "notFound" }] }),
    "This isn’t there any more, so its labels weren’t changed: Bill",
  ],
  [
    "a label was deleted meanwhile",
    () => refusal(400, "invalidRequest", "/threads/0/putOn/0"),
    "One of those labels isn’t there any more, so nothing was changed on this: Bill",
  ],
])(
  "a thread whose labels core doesn't change as %s goes back, with the reason",
  async (_name, answer, says) => {
    await open(BILL);
    await press("Label");
    await tick("Money");
    world.next.set(`${HOME}/threads:modify`, answer);
    await press("Done");
    expect([own(), line(), alerts()]).toEqual([["House"], undefined, [says]]);
  },
);

test("a tenth label can't be ticked, and that is said, with the deleted ones that count", async () => {
  const many = Array.from({ length: 9 }, (_one, nth) => ({ id: `lb_n${nth}`, name: `N${nth}` }));
  world.labels.set("home", [MONEY, ...many.slice(1)]);
  await open(BILL, [bill(on(...many.map(({ id }) => id)))]);
  await press("Label");
  await tick("Money");
  expect(box("Money").checked).toBe(false);
  expect(alerts()).toEqual([
    "A thread can have up to 9 labels. Take one off first. One that you deleted still counts.",
  ]);
  await tick("N3");
  expect(alerts()).toEqual([]);
  await tick("Money");
  expect(box("Money").checked).toBe(true);
});

test("a label has a page of its own with its threads, and older ones load there too", async () => {
  world.most = 1;
  await open(LABEL);
  expect([title(), cards(), where()]).toEqual(["House", ["Bill"], LABEL]);
  await press("Show older");
  expect(cards()).toEqual(["Bill", "Claim"]);
  expect(labelsOf("Claim")).toEqual(["House"]);
  await follow(/Claim/);
  expect(document.querySelector(".back")?.textContent).toMatch(/House$/);
});

test("a thread leaves the list of a label at once when that is taken off or it goes to Trash", async () => {
  await open(LABEL);
  await follow(/Bill/);
  await press("Label");
  await tick("House");
  await press("Done");
  await after(tab.history.back);
  expect(cards()).toEqual(["Claim"]);
  await follow(/Claim/);
  await press("Trash");
  expect(cards()).toEqual([]);
  expect(screen.getByText("There’s nothing here.")).toBeTruthy();
  await follow(/^Trash/);
  // It keeps its labels there.
  expect(labelsOf("Claim")).toEqual(["House"]);
});

test("Labels opens the list of labels, with how many threads each has", async () => {
  await open("/everything");
  expect(world.paths()).not.toContain(`${HOME}/labels`);
  expect(button("Labels").getAttribute("aria-expanded")).toBe("false");
  await press("Labels");
  expect(menu()).toEqual(["Camping", "House 2 threads", "Money"]);
  await follow(/^House/);
  expect([where(), title(), cards()]).toEqual([LABEL, "House", ["Bill", "Claim"]]);
  // On a phone the button has the label's name, and the list is closed.
  const now = button("Label: House");
  expect([now.getAttribute("aria-expanded"), now.getAttribute("aria-current")]).toEqual([
    "false",
    "true",
  ]);
  await after(tab.history.back);
  expect(title()).toBe("Everything");
});

test("the numbers come again after a change while they show, and say so if they can't come", async () => {
  await open("/everything");
  world.next.set(`${HOME}/labels`, () => new Response(null, { status: 500 }));
  await press("Labels");
  expect(menu()).toEqual(["Camping", "House", "Money"]);
  expect(screen.getByText("Couldn’t get how many threads each label is on.")).toBeTruthy();
  await press("Refresh");
  expect(menu()).toEqual(["Camping", "House 2 threads", "Money"]);
});

test.each(["/everything/label/lb_gone", "/everything/label/lb_other"])(
  "a label that isn't there says so: %s",
  async (path) => {
    await open(path);
    expect([title(), alerts()]).toEqual(["Label", ["This label isn’t there any more."]]);
    expect(world.calls.some(({ address }) => address.includes("list=lb_"))).toBe(false);
  },
);

test("a label that was deleted on another device just now is gone", async () => {
  await open("/everything");
  await press("Labels");
  world.labels.set("home", [MONEY]);
  await follow(/^House/);
  expect(alerts()).toEqual(["This label isn’t there any more."]);
});

test("a label that another device brings back shows its threads", async () => {
  world.labels.set("home", [MONEY]);
  await open(LABEL);
  world.labels.set("home", [MONEY, HOUSE]);
  await press("Refresh");
  expect([title(), cards()]).toEqual(["House", ["Bill", "Claim"]]);
});

async function manage(path = "/everything"): Promise<void> {
  await open(path);
  if (screen.queryByRole("button", { name: "Manage labels" }) === null) {
    await press(/^(Label: )?(Labels|House)$/);
  }
  button("Manage labels").focus();
  await press("Manage labels");
}

test("a label can be added, and the wrong names are refused without asking core", async () => {
  await manage();
  expect(rows()).toEqual(["Camping No thread has it", "House 2 threads", "Money No thread has it"]);
  for (const [name, says] of [
    ["", "A label needs a name."],
    ["house", "You already have a label called “House”."],
    ["Now", "“Now” is a place, so a label can’t have that name."],
  ] as const) {
    await type("Add a label", name);
    await press("Add");
    expect(alerts()).toEqual([says]);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Add a label" }));
  }
  expect(world.labelChanges).toEqual([]);
  await type("Add a label", "Garden");
  await press("Add");
  expect(world.labelChanges).toEqual([["POST", undefined, "Garden"]]);
  expect(rows()).toEqual([
    "Camping No thread has it",
    "Garden No thread has it",
    "House 2 threads",
    "Money No thread has it",
  ]);
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Add a label" }).value).toBe("");
});

test("a label that core refuses to add goes away, with the reason beside its name", async () => {
  await manage();
  await type("Add a label", "Garden");
  const answer = later(`${HOME}/labels`, () => refusal(409, "conflict", "/name"));
  await press("Add");
  expect(rows()).toHaveLength(4);
  await answer();
  expect(rows()).toHaveLength(3);
  expect(alerts()).toEqual(["You already have a label called “Garden”."]);
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Add a label" }).value).toBe(
    "Garden",
  );
});

test("a refusal that comes after the dialog was closed shows on the page", async () => {
  await manage();
  await type("Add a label", "Garden");
  const answer = later(`${HOME}/labels`, () => refusal(400, "invalidRequest"));
  await press("Add");
  await press("Close");
  await answer();
  expect(alerts()).toEqual(["jmail can’t use that name."]);
});

test("a renamed label has its new name everywhere at once", async () => {
  await manage(LABEL);
  await press(/^House/);
  await type("Name", "Home");
  await press("Rename");
  expect(world.labelChanges).toEqual([["PATCH", "lb_house", "Home"]]);
  expect(document.activeElement?.textContent).toMatch(/^Home/);
  await press("Close");
  expect(title()).toBe("Home");
  expect(labelsOf("Bill")).toEqual(["Home"]);
});

test("a name that core says is taken comes back into the field, with the reason", async () => {
  await manage();
  await press(/^House/);
  await type("Name", "Home");
  world.next.set(`${HOME}/labels/lb_house`, () => refusal(409, "conflict", "/name"));
  await press("Rename");
  expect(rows()).toContain("House 2 threads");
  expect(alerts()).toEqual(["You already have a label called “Home”."]);
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Name" }).value).toBe("Home");
});

test("deleting a label asks first, hides it everywhere at once, and can be undone", async () => {
  await manage(LABEL);
  await press(/^House/);
  await press("Delete this label");
  expect(document.querySelector(".question p")?.textContent).toBe(
    "Delete “House”? 2 threads will lose this label. No mail is deleted.",
  );
  expect(document.activeElement).toBe(button("Keep it"));
  await press("Keep it");
  expect(world.labelChanges).toEqual([]);
  expect(document.activeElement).toBe(button("Delete this label"));
  await press("Delete this label");
  await press("Delete label");
  expect(world.labelChanges).toEqual([["DELETE", "lb_house", undefined]]);
  expect(rows()).toEqual(["Camping No thread has it", "Money No thread has it"]);
  // The page behind the dialog can't be used, so the line is in the dialog.
  const inside = within(dialog() ?? document.body);
  expect(line()).toBe("Deleted the label “House”. No mail was deleted");
  expect(document.activeElement).toBe(inside.getByRole("heading", { name: "Manage labels" }));
  expect(alerts()).toEqual(["This label isn’t there any more."]);
  await after(() => fireEvent.click(inside.getByRole("button", { name: "Undo" })));
  expect(world.labelChanges.at(-1)).toEqual(["RESTORE", "lb_house", undefined]);
  expect(line()).toBe("Brought back the label “House”");
  await press("Close");
  expect([title(), cards()]).toEqual(["House", ["Bill", "Claim"]]);
  expect(document.activeElement).toBe(button("Manage labels"));
});

test("a label that core couldn't delete comes back", async () => {
  await manage();
  await press(/^House/);
  await press("Delete this label");
  world.next.set(`${HOME}/labels/lb_house`, () => new Response(null, { status: 429 }));
  await press("Delete label");
  expect(rows()).toHaveLength(3);
  expect(line()).toBeUndefined();
  expect(alerts()).toEqual(["“House” wasn’t deleted. Something went wrong. Try again."]);
});

const TAKEN = "You have another label called “House” now, so the deleted one wasn’t brought back.";

test("a deleted label whose name is taken since says so, here or on another device", async () => {
  await manage();
  await press(/^House/);
  await press("Delete this label");
  await press("Delete label");
  await type("Add a label", "House");
  await press("Add");
  await press("Undo");
  expect(alerts()).toEqual([TAKEN]);
  expect(world.labelChanges.map(([how]) => how)).toEqual(["DELETE", "POST"]);
  // It can still be undone, once the other is called something else.
  expect(button("Undo")).toBeTruthy();
});

test("a deleted label whose name was taken on another device says so", async () => {
  await manage();
  await press(/^House/);
  await press("Delete this label");
  await press("Delete label");
  world.next.set(`${HOME}/labels:restore`, () => refusal(409, "conflict", "/name"));
  await press("Undo");
  expect([alerts(), line()]).toEqual([[TAKEN], undefined]);
  expect(rows()).toHaveLength(2);
});

test("Manage labels from the labels of a thread keeps the ticks, and the focus goes back", async () => {
  await open(BILL);
  button("Label").focus();
  await press("Label");
  await tick("Money");
  await press("Manage labels");
  expect(screen.getByRole("heading", { name: "Manage labels" })).toBeTruthy();
  expect(sent()).toEqual({ id: "bill", putOn: ["lb_money"], arrived: 8 });
  expect(line()).toBe("Labelled Money");
  await press("Close");
  expect(document.activeElement).toBe(button("Label"));
  expect(line()).toBe("Labelled Money");
});

test("each of several accounts has its own labels, and a label's page only its account's threads", async () => {
  world.labels.set("club", [{ id: "lb_trips", name: "Trips" }]);
  world.accounts = [
    account({ id: "home", name: "Home", threads: [bill()] }),
    account({ id: "club", name: "Club", threads: [tent(on("lb_trips"))] }),
  ];
  await start("/everything");
  await press("Labels");
  expect(menu()).toEqual(["Camping", "House 1 thread", "Money", "Trips 1 thread"]);
  await follow(/^Trips/);
  expect([title(), cards()]).toEqual(["Trips", ["Tent"]]);
  expect(screen.queryByRole("heading", { name: /Club/ })).toBeNull();
  await after(() => tab.comeBack());
  expect(world.calls.some(({ address }) => address.includes("home/threads?list=lb_trips"))).toBe(
    false,
  );
});

test("a login that ends leaves no label for the next person", async () => {
  await open(BILL);
  await press("Label");
  await tick("Money");
  world.next.set("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  world.next.set(`${HOME}/threads:modify`, () => new Response(null, { status: 401 }));
  await press("Done");
  expect(button("Log in")).toBeTruthy();
  expect([where(), document.body.textContent?.includes("House")]).toEqual(["/", false]);
});
