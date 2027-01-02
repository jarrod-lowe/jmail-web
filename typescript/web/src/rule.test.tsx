import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./app";
import type { Rule } from "./core";
import {
  account,
  copyOf,
  device,
  ORIGIN,
  rule,
  ruleParts,
  SAVED,
  services,
  startingRule,
  type Tab,
  thread,
} from "./fakes";
import { createSession } from "./session";

/** The page of the rules. */

const page = new DOMParser().parseFromString(
  '<meta name="settings" content="/settings.madeup.json" />',
  "text/html",
);
const RULES = "/v1/accounts/home/rules";
const PARTS = "/v1/rule-parts";

let world: ReturnType<typeof services>;
let tab: Tab;

beforeEach(() => {
  world = services();
  world.accounts = [account({ id: "home", name: "Home", threads: [thread({ id: "kiaora" })] })];
  world.labels.set("home", [{ id: "lb_school", name: "School mail" }]);
  has("home", [rule("join"), rule("school"), rule("bills"), rule("answers", { enabled: false })]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function has(at: string, rules: Rule[]): void {
  world.rules.set(at, {
    lists: [{ when: "message.arrives", rules }],
    afterEverything: [rule("no-place", { name: "No place yet" })],
  });
}
const settle = () =>
  new Promise((done) => {
    setTimeout(done, 20);
  });
const after = (what: () => unknown) =>
  act(async () => {
    what();
    await settle();
  });
async function open(path = "/rules"): Promise<void> {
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
const heading3 = () => screen.getAllByRole("heading", { level: 3 }).map((one) => one.textContent);
const control = (name: string) => screen.getByRole("switch", { name });
const where = () => new URL(tab.location.href).pathname;
const names = (within_: ParentNode | null = document) =>
  [...(within_?.querySelectorAll(".about > bdi:first-child") ?? [])].map((one) => one.textContent);
const own = () => names().filter((name) => name !== "No place yet");
/** As core has them. */
const kept = () => world.rules.get("home")?.lists[0]?.rules.map(({ id }) => id);
const line = () => document.querySelector(".moved p:not([role])")?.textContent;
const alerts = () =>
  screen
    .queryAllByRole("alert")
    .map((one) => one.textContent)
    .filter(Boolean);
const asked = () => world.ruleChanges;
/** What it was asked with. */
const sent = () => asked().map(([, , wanted]) => wanted);
const focus = () => document.activeElement;
const card = (name: string) => button(new RegExp(`^${name}`)).closest("li");
const gets = () =>
  world.calls.filter(({ method, address }) => method === "GET" && address.endsWith("/rules"));

/** The answer to the next call of a path comes when the test says. */
function later(path: string, answer: () => Response) {
  let give: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    give = resolve;
  });
  world.next.set(path, async () => {
    await wait;
    return answer();
  });
  return () => after(() => give?.());
}
const refusal =
  (status: number, kind: string, ...at: string[]) =>
  () =>
    Response.json(
      { error: { kind, fields: at.map((name) => ({ in: "body", name })) } },
      { status },
    );
const pathOf = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : input, ORIGIN).pathname;
/** Core can't be reached for these paths until the test says. */
function cutOff(...paths: string[]) {
  const reach = world.fetch;
  let isCut = true;
  world.fetch = async (input, init) => {
    if (isCut && paths.some((path) => pathOf(input).startsWith(path))) {
      throw new TypeError("no network");
    }
    return reach(input, init);
  };
  return () => {
    isCut = false;
  };
}

test("the menu leads to the rules, in their order, with core's own below", async () => {
  await open("/");
  await press("Menu");
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Rules" })));
  expect(where()).toBe("/rules");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Rules");
  expect(focus()).toBe(screen.getByRole("heading", { level: 1 }));
  expect(screen.queryByRole("link", { name: "Log out" })).toBeNull();
  expect(screen.getAllByRole("heading", { level: 3 }).map((one) => one.textContent)).toEqual([
    "Message arrives",
    "After everything",
  ]);
  expect(names()).toEqual(["Join", "School", "Bills", "Answers", "No place yet"]);
  expect(button(/^Answers/).textContent).toContain("Off");
  // No list shows, and the way back is to the one that did.
  expect(document.querySelector(".tabs [aria-current]")).toBeNull();
  await after(() => fireEvent.click(document.querySelector(".back") ?? document.body));
  expect(where()).toBe("/");
});

test("a rule opens to its description and its steps", async () => {
  has("home", [
    rule("school", {
      description: "Anything from school.",
      steps: [
        { if: ["message.domains", "contains", ["school.example"]] },
        {
          do: "labelThread",
          args: { thread: { ref: "message.thread" }, label: { id: "lb_school" } },
        },
      ],
    }),
  ]);
  await open();
  expect(document.querySelector("ol")).toBeNull();
  await press(/^School/);
  const steps = within(card("School") ?? document.body)
    .getAllByRole("listitem")
    .map((one) => [...one.children].map((part) => part.textContent).join("|"));
  expect(steps).toEqual([
    "1|If|Message › domains contains school.example",
    "2|Do|Label thread thread: Message › thread, label: School mail",
  ]);
  expect(card("School")?.textContent).toContain("Anything from school.");
  await press(/^School/);
  expect(document.querySelector("ol")).toBeNull();
});

test("core's own rules open, and have nothing to press", async () => {
  await open();
  await press(/^No place yet/);
  expect(within(card("No place yet") ?? document.body).getAllByRole("button")).toHaveLength(1);
  expect(screen.queryByRole("switch")).toBeNull();
});

test.each([
  ["labelDeleted", "Uses a label that was deleted, so it doesn’t run"],
  ["somethingNew", "Something is wrong with this rule, so it doesn’t run"],
])("a rule with the problem %s says so", async (problem, says) => {
  has("home", [rule("school", { problem })]);
  await open();
  expect(document.querySelector(".wrong")?.textContent).toBe(says);
});

test("a step that the app doesn't know doesn't break the page", async () => {
  has("home", [rule("odd", { steps: [{}, { if: [5] }] })]);
  await open("/rules/home/odd");
  expect(screen.getAllByText("A step with something that this app doesn’t know")).toHaveLength(2);
});

test("the switch turns a rule off at once, and on again", async () => {
  await open("/rules/home/join");
  const answer = later(`${RULES}/join`, () => Response.json(rule("join", { enabled: false })));
  await after(() => fireEvent.click(control("On: Join")));
  expect(control("On: Join").getAttribute("aria-checked")).toBe("false");
  await after(() => fireEvent.click(control("On: Join")));
  expect(control("On: Join").getAttribute("aria-checked")).toBe("true");
  // The second waits for the first.
  expect(asked()).toEqual([["PATCH", "join", { enabled: false }]]);
  await answer();
  expect(asked().at(-1)).toEqual(["PATCH", "join", { enabled: true }]);
  expect(control("On: Join").getAttribute("aria-checked")).toBe("true");
  expect([line(), alerts()]).toEqual([undefined, []]);
});

test("a rule moves up and down, and its button keeps the focus", async () => {
  await open("/rules/home/bills");
  await press("Move up: Bills");
  expect(own()).toEqual(["Join", "Bills", "School", "Answers"]);
  expect(focus()).toBe(button("Move up: Bills"));
  expect(screen.getByText("“Bills” is now 2 of 4")).toBeTruthy();
  await press("Move up: Bills");
  expect(button("Move up: Bills").getAttribute("aria-disabled")).toBe("true");
  expect(focus()).toBe(button("Move up: Bills"));
  await press("Move up: Bills");
  await press("Move down: Bills");
  expect(sent()).toEqual([
    { position: { before: "school" } },
    { position: { before: "join" } },
    { position: { after: "join" } },
  ]);
  expect(kept()).toEqual(["join", "bills", "school", "answers"]);
  expect(own()).toEqual(["Join", "Bills", "School", "Answers"]);
});

test("quick moves go to core one after the other", async () => {
  await open("/rules/home/answers");
  await after(() => {
    fireEvent.click(button("Move up: Answers"));
    fireEvent.click(button("Move up: Answers"));
    fireEvent.click(button("Move up: Answers"));
  });
  expect(own()).toEqual(["Answers", "Join", "School", "Bills"]);
  expect(kept()).toEqual(["answers", "join", "school", "bills"]);
});

test("deleting doesn't ask, and can be undone, to where the rule was", async () => {
  has("home", [
    rule("join"),
    rule("school", {
      description: "Why",
      enabled: false,
      problem: "labelDeleted",
      from: { id: "school", rev: 2, edited: true },
    }),
    rule("bills"),
  ]);
  world.starting = [startingRule("school", {}, 2)];
  await open("/rules/home/school");
  await press("Delete: School");
  expect(own()).toEqual(["Join", "Bills"]);
  expect(line()).toBe("Deleted the rule “School”");
  expect(focus()).toBe(button(/^Bills/));
  expect(kept()).toEqual(["join", "bills"]);
  button("Undo").focus();
  await press("Undo");
  expect(own()).toEqual(["Join", "School", "Bills"]);
  expect(kept()).toEqual(["join", "school", "bills"]);
  expect(line()).toBe("Brought back the rule “School”");
  expect(focus()).toBe(button(/^School/));
  const { steps } = rule("school");
  expect(asked().at(-1)).toEqual([
    "POST",
    "school",
    {
      id: "school",
      when: "message.arrives",
      name: "School",
      description: "Why",
      enabled: false,
      steps,
      from: { id: "school", rev: 2 },
      position: { after: "join" },
    },
  ]);
});

test("an undo brings back the rule as core had it, if another device had changed it", async () => {
  await open("/rules/home/school");
  has("home", [rule("join"), rule("school", { name: "Swimming", enabled: false, steps: [] })]);
  await press("Delete: School");
  await press("Undo");
  expect(asked().at(-1)?.[2]).toMatchObject({ name: "Swimming", enabled: false, steps: [] });
  expect(own()).toContain("Swimming");
});

test("the last rule can be deleted", async () => {
  has("home", [rule("join")]);
  await open("/rules/home/join");
  await press("Delete: Join");
  expect(focus()).toBe(screen.getByRole("heading", { level: 1 }));
  expect(screen.getByText("You have no rules here.")).toBeTruthy();
  await press("Undo");
  expect(asked().at(-1)?.[2]).toMatchObject({ position: { at: "first" } });
  expect(own()).toEqual(["Join"]);
});

test("an undo still works on another page", async () => {
  await open("/rules/home/school");
  await press("Delete: School");
  await after(() => fireEvent.click(screen.getByRole("link", { name: /^Now/ })));
  expect(line()).toBe("Deleted the rule “School”");
  await press("Undo");
  expect(kept()).toEqual(["join", "school", "bills", "answers"]);
});

test("an undo waits for core to have deleted the rule", async () => {
  await open("/rules/home/school");
  const answer = later(`${RULES}/school`, () => {
    has("home", [rule("join"), rule("bills")]);
    return Response.json(rule("school"));
  });
  await press("Delete: School");
  await press("Undo");
  expect(own()).toEqual(["Join", "School", "Bills", "Answers"]);
  expect(asked()).toHaveLength(1);
  await answer();
  expect(asked().at(-1)?.slice(0, 2)).toEqual(["POST", "school"]);
  expect(kept()).toEqual(["join", "school", "bills"]);
});

test("if core refused to delete it, an undo has nothing to do", async () => {
  await open("/rules/home/school");
  const answer = later(`${RULES}/school`, refusal(429, "tooMany"));
  await press("Delete: School");
  await press("Undo");
  await answer();
  expect(asked()).toHaveLength(1);
  expect(own()).toEqual(["Join", "School", "Bills", "Answers"]);
  expect(alerts()).toEqual([]);
});

test("a rule comes back as a copy of the version that core has now", async () => {
  const join = startingRule("join");
  has("home", [copyOf(join), rule("bills")]);
  world.starting = [join];
  await open("/rules/home/join");
  await press("Delete: Join");
  world.starting = [startingRule("join", { steps: [{ stop: true }] }, 2)];
  await press("Undo");
  const revs = [1, 2].map((rev) => ({ id: "join", rev }));
  expect(sent().slice(1)).toMatchObject(revs.map((from) => ({ from })));
  expect(world.rules.get("home")?.lists[0]?.rules[0]).toMatchObject({
    steps: join.steps,
    from: { rev: 2, edited: true },
  });
  expect(alerts()).toEqual([]);
});

test("a rule comes back as no copy if its starting rule is gone", async () => {
  has("home", [copyOf(startingRule("join")), rule("bills")]);
  await open("/rules/home/join");
  await press("Delete: Join");
  await press("Undo");
  const froms = sent().map((wanted) => "from" in wanted);
  expect(froms.slice(1)).toEqual([true, false]);
  expect(kept()).toEqual(["join", "bills"]);
  expect(alerts()).toEqual([]);
});

test("a rule comes back beside what is still there, if the rules around it changed meanwhile", async () => {
  await open("/rules/home/bills");
  await press("Delete: Bills");
  // On another device.
  has("home", [rule("join"), rule("answers")]);
  await press("Undo");
  expect(
    sent()
      .slice(1)
      .map(({ position }) => position),
  ).toEqual([{ after: "school" }, { after: "join" }]);
  expect(own()).toEqual(["Join", "Bills", "Answers"]);
});

test("if an undo can't reach core, the user can try again", async () => {
  await open("/rules/home/school");
  await press("Delete: School");
  const reach = cutOff(RULES);
  await press("Undo");
  expect(own()).toEqual(["Join", "Bills", "Answers"]);
  expect(alerts()).toContain("“School” wasn’t brought back. Couldn’t reach jmail. Try again.");
  expect(line()).toBe("Deleted the rule “School”");
  reach();
  await press("Undo");
  expect(kept()).toEqual(["join", "school", "bills", "answers"]);
  expect(alerts()).toEqual([]);
});

test("an undo that fails leaves the undo of what was deleted after it", async () => {
  await open("/rules");
  await press(/^School/);
  await press(/^Bills/);
  await press("Delete: School");
  const answer = later(RULES, refusal(400, "invalid", "/steps"));
  await press("Undo");
  await press("Delete: Bills");
  await answer();
  expect(alerts()).toHaveLength(1);
  expect(line()).toBe("Deleted the rule “Bills”");
  await press("Undo");
  expect(kept()).toEqual(["join", "bills", "answers"]);
});

test.each<[string, () => Response, string]>([
  ["other changes get in the way", refusal(409, "conflict"), "Something went wrong. Try again."],
  ["core has an error", refusal(500, "failed"), "Couldn’t reach jmail. Try again."],
  [
    "core refuses it",
    refusal(400, "invalid", "/steps/0"),
    "jmail doesn’t take its steps any more.",
  ],
])("if %s, the rule is as core has it, and a line says why", async (_why, answer, says) => {
  await open("/rules/home/answers");
  const reach = world.fetch;
  world.fetch = async (input, init) => (init?.method === "PATCH" ? answer() : reach(input, init));
  await after(() => fireEvent.click(control("On: Answers")));
  expect(control("On: Answers").getAttribute("aria-checked")).toBe("false");
  expect(alerts()).toEqual([`“Answers” wasn’t turned on. ${says}`]);
});

test("a change whose answer was lost shows as done", async () => {
  await open("/rules/home/join");
  const reach = world.fetch;
  world.fetch = async (input, init) => {
    const response = await reach(input, init);
    if (init?.method === "PATCH" || init?.method === "DELETE") {
      throw new TypeError("no network");
    }
    return response;
  };
  await press("Move down: Join");
  expect(own()).toEqual(["School", "Join", "Bills", "Answers"]);
  await press("Delete: Join");
  expect(own()).toEqual(["School", "Bills", "Answers"]);
  expect([line(), alerts()]).toEqual(["Deleted the rule “Join”", []]);
});

test("a rule that is gone leaves the page, and a line says so", async () => {
  await open("/rules/home/join");
  has("home", [rule("school"), rule("bills")]);
  await press("Move down: Join");
  expect(own()).toEqual(["School", "Bills"]);
  expect(alerts()).toContain("“Join” wasn’t moved. It isn’t there any more.");
});

test("a move past a rule that is gone doesn't happen", async () => {
  await open("/rules/home/join");
  has("home", [rule("join"), rule("bills")]);
  await press("Move down: Join");
  expect(own()).toEqual(["Join", "Bills"]);
  expect(alerts()).toEqual(["“Join” wasn’t moved. Your rules were changed somewhere else."]);
});

test("the rules come again when the user is back, and with Refresh", async () => {
  await open();
  has("home", [rule("join")]);
  await after(tab.comeBack);
  expect(own()).toEqual(["Join"]);
  has("home", [rule("join"), rule("bills")]);
  await press("Refresh");
  expect(own()).toEqual(["Join", "Bills"]);
  const before = gets().length;
  await after(() => fireEvent.click(screen.getByRole("link", { name: /^Now/ })));
  await after(tab.comeBack);
  expect(gets()).toHaveLength(before);
});

test("what couldn't be got again stays, and the page says so", async () => {
  await open();
  const reach = cutOff(RULES);
  await after(tab.comeBack);
  expect(own()).toHaveLength(4);
  expect(alerts()).toEqual(["Couldn’t refresh. These are the rules as they were."]);
  reach();
  await press("Refresh");
  expect(alerts()).toEqual([]);
});

test("if they don't come, the user can try again", async () => {
  const reach = cutOff(RULES);
  await open();
  expect(alerts()[0]).toContain("Couldn’t get the rules.");
  reach();
  await press("Try again");
  expect(own()).toHaveLength(4);
});

test("the rules can be used before core has given the names in their steps", async () => {
  await open("/");
  const answer = later(PARTS, () => Response.json(ruleParts()));
  await press("Menu");
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Rules" })));
  await press(/^School/);
  expect(heading3()).toEqual(["Your rules", "After everything"]);
  expect(document.querySelector("ol")).toBeNull();
  expect(within(card("School") ?? document.body).getByText("Loading…")).toBeTruthy();
  await press("Move up: School");
  await answer();
  expect(kept()).toEqual(["school", "join", "bills", "answers"]);
  expect(heading3()).toEqual(["Message arrives", "After everything"]);
  expect(card("School")?.querySelector("ol")?.textContent).toBe(
    "1RunMessage message: trigger › message",
  );
});

test("without the names a rule can still be used, and the user can try again", async () => {
  const reach = cutOff(PARTS);
  await open("/rules/home/school");
  expect(alerts()).toEqual(["Couldn’t get what its steps say.Try again"]);
  await after(() => fireEvent.click(control("On: School")));
  expect(control("On: School").getAttribute("aria-checked")).toBe("false");
  reach();
  await press("Try again");
  expect(alerts()).toEqual([]);
  expect(card("School")?.querySelector("ol")).toBeTruthy();
});

test("the names are asked for with the rules, and the browser may keep them", async () => {
  await open("/");
  expect(world.partsAsked).toEqual([]);
  await press("Menu");
  await after(() => fireEvent.click(screen.getByRole("link", { name: "Rules" })));
  await after(tab.comeBack);
  expect(world.partsAsked.map(([search]) => search)).toEqual(["?lang=en", "?lang=en"]);
  for (const [, init] of world.partsAsked) {
    expect(init?.cache).toBeUndefined();
    expect(new Headers(init?.headers).has("If-None-Match")).toBe(false);
  }
});

test("names that couldn't be got again stay", async () => {
  await open("/rules/home/school");
  cutOff(PARTS);
  await after(tab.comeBack);
  expect(card("School")?.querySelector("ol")).toBeTruthy();
  expect(alerts()).toEqual([]);
});

test("a rule has an address, which opens it", async () => {
  await open("/rules/home/bills");
  expect(button(/^Bills/).getAttribute("aria-expanded")).toBe("true");
  expect(focus()).toBe(button(/^Bills/));
  expect(button(/^Join/).getAttribute("aria-expanded")).toBe("false");
});

test("the address of a rule that is gone says so, and shows the others", async () => {
  await open("/rules/home/gone");
  expect(alerts()).toEqual(["That rule isn’t there any more."]);
  expect(own()).toHaveLength(4);
});

test("with several accounts, each has rules of its own", async () => {
  world.accounts = [account({ id: "home", name: "Home" }), account({ id: "work", name: "Work" })];
  has("work", [rule("join"), rule("rosters")]);
  await open();
  const [home, work] = screen.getAllByRole("region").filter((one) => one.matches(".of"));
  expect(names(home)).toEqual(["Join", "School", "Bills", "Answers", "No place yet"]);
  expect(names(work)).toEqual(["Join", "Rosters", "No place yet"]);
  await after(() =>
    fireEvent.click(within(work ?? document.body).getByRole("button", { name: /^Join/ })),
  );
  await press("Delete: Join");
  expect(names(work)).toEqual(["Rosters", "No place yet"]);
  expect(kept()).toHaveLength(4);
});

test("a login that has ended leaves the rules", async () => {
  await open("/rules/home/join");
  const reach = world.fetch;
  world.fetch = async (input, init) =>
    pathOf(input).startsWith(RULES)
      ? new Response(null, { status: 401 })
      : pathOf(input) === "/oauth2/token"
        ? Response.json({ error: "invalid_grant" }, { status: 400 })
        : reach(input, init);
  await after(() => fireEvent.click(control("On: Join")));
  expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
  expect(document.body.textContent).not.toContain("Join");
});
