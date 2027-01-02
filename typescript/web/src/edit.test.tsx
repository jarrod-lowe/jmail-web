import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Rule } from "./core";
import {
  account,
  device,
  ORIGIN,
  rule,
  ruleParts,
  SAVED,
  services,
  type Tab,
  thread,
} from "./fakes";
import { createSession, type Session } from "./session";

/** Changing a rule on the page of the rules. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const SCHOOL = "/v1/accounts/home/rules/school";
const look = { run: "message", args: { message: { ref: "trigger.message" } } };
const check = { if: ["message.domains", "contains", ["school.example"]] };
const onLabel = {
  do: "labelThread",
  args: { thread: { ref: "message.thread" }, label: { id: "lb_school" } },
};

let world: ReturnType<typeof services>;
let tab: Tab;
let session: Session;

beforeEach(() => {
  world = services();
  world.accounts = [account({ id: "home", name: "Home", threads: [thread({ id: "kiaora" })] })];
  world.labels.set("home", [
    { id: "lb_school", name: "School mail" },
    { id: "lb_bills", name: "Bills" },
  ]);
  has([rule("join"), rule("school", { description: "Why.", steps: [look, check, onLabel] })]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const has = (rules: Rule[]) =>
  world.rules.set("home", { lists: [{ when: "message.arrives", rules }], afterEverything: [] });
const settle = () =>
  new Promise((done) => {
    setTimeout(done, 20);
  });
const after = (what: () => unknown) =>
  act(async () => {
    what();
    await settle();
  });
async function open(path = "/rules/home/school"): Promise<void> {
  const phone = device((...call) => world.fetch(...call), world.live.Socket);
  phone.openTab().localStorage.setItem(SAVED, world.give());
  tab = phone.openTab(ORIGIN + path);
  session = createSession(page, tab);
  render(<App session={session} />);
  await act(session.open);
  await after(() => undefined);
}
async function edit(): Promise<void> {
  await open();
  await press("Edit: School");
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => after(() => fireEvent.click(button(name)));
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const write = (name: string, value: string) =>
  after(() => fireEvent.change(field(name), { target: { value } }));
/** Picks what is called this from a list. */
const pick = (name: string, wanted: string) => {
  const one = [...field(name).querySelectorAll("option")].find(
    ({ textContent }) => textContent === wanted,
  );
  if (!one) {
    throw new Error(`there is no ${wanted}`);
  }
  return write(name, one.value);
};
const options = (name: string) =>
  [...field(name).querySelectorAll("option")].map(({ textContent }) => textContent);
const chosen = (name: string) =>
  [...field(name).querySelectorAll("option")].find(({ value }) => value === field(name).value)
    ?.textContent;
/** The steps, each as a line, or that it is open. */
const lines = () =>
  [...document.querySelectorAll(".editor ol > li")].map((one) =>
    one.classList.contains("step-open")
      ? "open"
      : (one.querySelector(".step > :last-child")?.textContent ?? ""),
  );
const wrongs = () =>
  [...document.querySelectorAll(".row .wrong")]
    .map(({ textContent }) => textContent)
    .filter(Boolean);
const sent = () => world.ruleChanges.map(([, , wanted]) => wanted);
const kept = () => world.rules.get("home")?.lists[0]?.rules.find(({ id }) => id === "school");
const focus = () => document.activeElement;
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const refuse = (...fields: [name: string, why: string][]) =>
  world.next.set(SCHOOL, async () =>
    Response.json(
      {
        error: {
          kind: "invalid",
          fields: fields.map(([name, why]) => ({ in: "body", name, why })),
        },
      },
      { status: 400 },
    ),
  );
const isHeldBack = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

test("a rule turns into its fields, and only what changed is saved", async () => {
  await edit();
  expect(focus()).toBe(button(/^School/));
  expect([field("Name").value, field("Description").value]).toEqual(["School", "Why."]);
  expect(lines()).toEqual([
    "Message message: trigger › message",
    "Message › domains contains school.example",
    "Label thread thread: Message › thread, label: School mail",
  ]);
  expect(screen.queryByRole("switch", { name: "On: School" })).toBeNull();
  await write("Name", "Kura");
  expect(button(/^School/).textContent).toContain("Not saved");
  await press("Save");
  expect(sent()).toEqual([{ name: "Kura" }]);
  expect(kept()).toMatchObject({ name: "Kura", description: "Why." });
  expect(document.querySelector(".editor")).toBeNull();
  expect(line()).toContain("Saved the rule “Kura”");
  expect(focus()).toBe(button(/^Kura/));
});

test("undo brings back the name, the description and the steps", async () => {
  await edit();
  await write("Name", "Kura");
  await write("Description", "");
  await press(/^3 Do/);
  await press("Delete step 3");
  await press("Save");
  expect(kept()).toMatchObject({ name: "Kura", steps: [look, check] });
  expect(kept()).not.toHaveProperty("description");
  await press("Undo");
  expect(kept()).toMatchObject({
    name: "School",
    description: "Why.",
    steps: [look, check, onLabel],
  });
});

test("cancel throws the changes away, and nothing changed is nothing to save", async () => {
  await edit();
  await write("Name", "Kura");
  await press("Cancel");
  expect(focus()).toBe(button("Edit: School"));
  await press("Edit: School");
  expect(field("Name").value).toBe("School");
  await press("Save");
  expect(document.querySelector(".editor")).toBeNull();
  expect(sent()).toEqual([]);
});

test("one step is open at a time, and the focus goes with it", async () => {
  await edit();
  await press(/^2 If/);
  expect(lines()[1]).toBe("open");
  expect(focus()).toBe(field("value"));
  await press(/^3 Do/);
  expect(lines()[1]).not.toBe("open");
  expect(focus()).toBe(field("action"));
  await press("Close this step");
  expect(focus()).toBe(button(/^3 Do/));
});

test("an if offers what the steps above give, and says what each is", async () => {
  await edit();
  await press(/^2 If/);
  expect(options("value")).toContain("Message › sender kind");
  expect(options("value")).not.toContain("Find thread › you wrote");
  const about = ruleParts()
    .modules.find(({ id }) => id === "message")
    ?.gives.find(({ key }) => key === "domains")?.about;
  expect(field("value").getAttribute("aria-describedby")).toBeTruthy();
  expect(screen.getByText(String(about))).toBeTruthy();
  await pick("value", "Message › sender kind");
  expect(options("compare")).toEqual(["is", "is not", "exists", "missing"]);
  await pick("any of", "organisation");
  await pick("any of", "person");
  await press("Take out: organisation");
  expect(focus()).toBe(field("any of"));
  await press("Save");
  expect(kept()?.steps[1]).toEqual({ if: ["message.senderKind", "is", ["person"]] });
});

test("what is written is kept with Enter, and also without", async () => {
  await edit();
  await press(/^2 If/);
  await write("any of", " pool.example ");
  await after(() => fireEvent.keyDown(field("any of"), { key: "Enter" }));
  expect(field("any of").value).toBe("");
  // One that is there already changes nothing.
  await write("any of", "school.example");
  await write("any of", "kura.example");
  await press("Save");
  expect(kept()?.steps[1]).toEqual({
    if: ["message.domains", "contains", ["school.example", "pool.example", "kura.example"]],
  });
});

test("what begins like one that is there doesn't take its place", async () => {
  await edit();
  await press(/Message › domains contains/);
  for (const text of ["school.example", "school.example.nz"]) {
    await write("any of", text);
  }
  await press("Save");
  expect(sent()).toEqual([
    {
      steps: [
        look,
        { if: ["message.domains", "contains", ["school.example", "school.example.nz"]] },
        onLabel,
      ],
    },
  ]);
});

test("what isn't a number has to be put right or cleared first", async () => {
  await edit();
  await press(/Message › domains contains/);
  await pick("value", "Message › to count");
  await pick("compare", "at least");
  await write("any of", "5");
  await after(() => fireEvent.keyDown(field("any of"), { key: "Enter" }));
  await write("any of", "many");
  await press("Save");
  expect(sent()).toEqual([]);
  expect(wrongs()).toContain("Compare it with a number.");
  // It is still there after the step was closed.
  await press("Close this step");
  await press(/Message › to count at least/);
  expect(field("any of").value).toBe("many");
  await write("any of", "");
  await press("Save");
  expect(sent()).toEqual([{ steps: [look, { if: ["message.toCount", "atLeast", [5]] }, onLabel] }]);
});

test("yes or no takes the place of the other, and a number has to be one", async () => {
  await edit();
  await press(/^2 If/);
  await pick("value", "Message › incoming");
  await pick("with", "yes");
  await pick("with", "no");
  await press("Add a step: If");
  await pick("value", "Message › to count");
  await pick("compare", "at least");
  await write("any of", "many");
  expect(wrongs()).toContain("That isn’t a number.");
  await write("any of", "5");
  await press("Save");
  expect(kept()?.steps[1]).toEqual({ if: ["message.incoming", "is", [false]] });
  expect(kept()?.steps[3]).toEqual({ if: ["message.toCount", "atLeast", [5]] });
});

test("steps are added, moved and deleted, and a screen reader hears of it", async () => {
  await edit();
  await press("Add a step: Do");
  expect(focus()).toBe(field("action"));
  await pick("action", "Move thread");
  expect(chosen("thread")).toBe("Message › thread");
  await pick("place", "Now");
  await press("Move step 4 up");
  expect(focus()).toBe(button("Move step 3 up"));
  expect(screen.getByText("Step 4 is now step 3 of 4")).toBeTruthy();
  await press("Delete step 3");
  expect(focus()).toBe(button(/^3 Do/));
  await press("Add a step: Stop");
  expect(focus()).toBe(button("Close this step"));
  await press("Save");
  expect(kept()?.steps).toEqual([look, check, onLabel, { stop: true }]);
});

test("what isn't always needed can be set, and left out again", async () => {
  await edit();
  await press("Add a step: Run");
  await pick("module", "Times");
  await pick("also set", "plus days");
  expect(focus()).toBe(field("plus days"));
  await pick("plus days", "Written here");
  await write("plus days, written here", "7");
  await pick("also set", "at hour");
  await press("Leave out: at hour");
  expect(focus()).toBe(field("also set"));
  await pick("time zone", "Written here");
  await write("time zone, written here", "Pacific/Auckland");
  await press("Save");
  expect(kept()?.steps[3]).toEqual({
    run: "times",
    args: { from: { ref: "trigger.now" }, timeZone: "Pacific/Auckland", plusDays: 7 },
  });
});

test("something from a step above can take the place of what is written", async () => {
  has([
    rule("school", {
      steps: [
        { run: "account", args: {} },
        { run: "times", args: { from: { ref: "trigger.now" }, timeZone: "Pacific/Auckland" } },
      ],
    }),
  ]);
  await edit();
  await press(/^2 Run/);
  expect(chosen("time zone")).toBe("Written here");
  expect(field("time zone, written here").value).toBe("Pacific/Auckland");
  await pick("time zone", "Account › time zone");
  expect(screen.queryByLabelText("time zone, written here")).toBeNull();
  await press("Save");
  expect(kept()?.steps[1]?.args).toMatchObject({ timeZone: { ref: "account.timeZone" } });
});

test("what is empty is said only after Save, which sends nothing", async () => {
  await edit();
  await write("Name", " ");
  await press("Add a step: Do");
  await pick("action", "Label thread");
  expect(wrongs()).toEqual([]);
  await press("Save");
  expect(wrongs()).toEqual(["Give it a name.", "Choose the label.", "2 things need fixing first."]);
  expect(focus()).toBe(field("Name"));
  await write("Name", "Kura");
  await pick("label", "Bills");
  expect(wrongs()).toEqual([]);
  expect(sent()).toEqual([]);
});

test("a step that needs one below it says so at once", async () => {
  await edit();
  await press(/^1 Run/);
  await press("Move step 1 down");
  expect(wrongs()).toEqual(["No step above it gives “Message › domains”."]);
  await press("Move step 2 up");
  expect(wrongs()).toEqual([]);
});

test("what core refuses is at its step, and all stays as it was written", async () => {
  await edit();
  await write("Name", "Kura");
  refuse(["/steps/2/args/label", "notThere"], ["/description", "somethingNew"]);
  await press("Save");
  expect(wrongs()).toEqual([
    "jmail doesn’t take this.",
    "“label”: this isn’t there any more.",
    "“School” wasn’t saved. Something in it needs fixing first.",
  ]);
  expect(focus()).toBe(field("Description"));
  expect(button(/^3 Do/).getAttribute("aria-describedby")).toBeTruthy();
  expect(field("Name").value).toBe("Kura");
  expect(kept()?.name).toBe("School");
  await write("Description", "Other.");
  await press("Save");
  expect(kept()).toMatchObject({ name: "Kura", description: "Other." });
});

test("Save waits for core, and nothing changes meanwhile", async () => {
  await edit();
  await write("Name", "Kura");
  let give: (() => void) | undefined;
  world.next.set(SCHOOL, async () => {
    await new Promise<void>((done) => {
      give = done;
    });
    return Response.json({ error: { kind: "invalid" } }, { status: 400 });
  });
  await press("Save");
  expect(button("Saving…").getAttribute("aria-disabled")).toBe("true");
  expect(document.querySelector(".editor")?.hasAttribute("inert")).toBe(true);
  await press("Saving…");
  await write("Name", "Other");
  expect(field("Name").value).toBe("Kura");
  await after(() => give?.());
  expect(button("Save")).toBeTruthy();
  expect(wrongs().join()).toContain("“School” wasn’t saved.");
});

test("what isn't saved is still there after looking at something else", async () => {
  await edit();
  expect(isHeldBack()).toBe(false);
  await write("Name", "Kura");
  expect(isHeldBack()).toBe(true);
  await after(() => session.go("/"));
  expect(isHeldBack()).toBe(true);
  await after(() => session.go("/rules"));
  expect(field("Name").value).toBe("Kura");
  // Closing its card keeps it too.
  await press(/^School/);
  expect(document.querySelector(".editor")).toBeNull();
  expect(button(/^School/).textContent).toContain("Not saved");
  await press(/^School/);
  await press("Cancel");
  expect(isHeldBack()).toBe(false);
});

test("a refusal that comes once the user is elsewhere is said there", async () => {
  await edit();
  await write("Name", "Kura");
  let give: (() => void) | undefined;
  world.next.set(SCHOOL, async () => {
    await new Promise<void>((done) => {
      give = done;
    });
    return Response.json({ error: { kind: "invalid", fields: [] } }, { status: 400 });
  });
  await press("Save");
  await after(() => session.go("/"));
  await after(() => give?.());
  expect(document.body.textContent).toContain("“School” wasn’t saved.");
  await after(() => session.go("/rules"));
  expect(field("Name").value).toBe("Kura");
});

test("a rule that was deleted elsewhere takes its changes with it", async () => {
  await edit();
  await write("Name", "Kura");
  has([rule("join")]);
  await press("Save");
  expect(document.querySelector(".editor")).toBeNull();
  expect(document.body.textContent).toContain("“School” wasn’t saved. It isn’t there any more.");
  expect(isHeldBack()).toBe(false);
});

test("logging out forgets what isn't saved", async () => {
  await edit();
  await write("Name", "Kura");
  await act(session.logOut);
  expect(isHeldBack()).toBe(false);
});

test("what the app doesn't know shows, and stays as it is", async () => {
  const odd = [
    { run: "moon", args: { phase: 3 } },
    { if: ["moon.phase", "is", [3]] },
    { do: "joinThread", args: { message: { ref: "trigger.message" }, thread: { id: "th_1" } } },
    {
      do: "setTimer",
      args: { thread: { ref: "joinThread.thread" }, at: { ref: "trigger.now" }, next: "Renew" },
    },
    {},
  ];
  has([rule("school", { steps: odd })]);
  await edit();
  await press(/^1 Run/);
  expect(chosen("module")).toBe("something that this app doesn’t know");
  await press(/^2 If/);
  expect(chosen("value")).toBe("something that this app doesn’t know");
  await press(/^3 Do/);
  expect(chosen("thread")).toBe("one certain thread");
  expect(options("thread")).toContain("New thread");
  await press(/^4 Do/);
  expect(screen.getByLabelText<HTMLInputElement>("name").value).toBe("next");
  await press(/^5/);
  expect(wrongs()).toEqual([]);
  await press("Add a step: Stop");
  await press("Save");
  expect(kept()?.steps).toEqual([...odd, { stop: true }]);
});

test("as many steps as there can be are all there is", async () => {
  has([rule("school", { steps: Array.from({ length: 20 }, () => look) })]);
  await edit();
  expect(screen.queryByRole("button", { name: "Add a step: If" })).toBeNull();
  expect(screen.getByText("A rule can have up to 20 steps.")).toBeTruthy();
  expect(within(document.body).queryAllByRole("button", { name: /^\d+ Run/ })).toHaveLength(20);
});

test("an argument with set choices keeps the one that is chosen", async () => {
  const message = { ref: "trigger.message" };
  has([rule("school", { steps: [{ do: "setMessage", args: { message, senderKind: "person" } }] })]);
  await edit();
  await press(/^1 Do/);
  await pick("sender kind", "bulk");
  expect(chosen("sender kind")).toBe("bulk");
  await press("Save");
  expect(kept()?.steps).toEqual([{ do: "setMessage", args: { message, senderKind: "bulk" } }]);
});
