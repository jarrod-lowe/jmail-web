// Proves in Chromium that the keyboard shortcuts work in the built app, also after a click in an email. All mail is invented.
// With a folder, it also puts pictures of the list of shortcuts there.
const assert = require("node:assert/strict");
const path = require("node:path");
const { start, account, listed, message, APP } = require("./stand-in.cjs");

const [folder] = process.argv.slice(2);
/** The label of whoever is blocked, as core makes it. */
const BLOCKED = "lb_blocked2222222222222222222";
/** Long enough that not all cards are in sight. */
const mailOf = () => {
  const reads = {};
  for (let nth = 12; nth > 0; nth -= 1) {
    const id = `t${nth}`;
    const body = (name) => ({ text: "", html: `<p>${name}</p>${"<p>More of it.</p>".repeat(20)}` });
    reads[id] = {
      thread: listed(id, `Letter ${nth}`, { lastAt: `2026-12-30T00:${nth + 10}:00Z`, people: [{ kind: "email", value: `p${nth}@example.com`, name: `Person ${nth}` }], count: 2 }),
      messages: [message(`${id}b`, body("Second"), { sortAt: "2026-12-30T00:20:00Z" }), message(`${id}a`, body("First"), { seen: false })],
      more: false,
    };
  }
  return { accounts: [{ ...account(Object.values(reads).map(({ thread }) => thread)), labels: [{ id: BLOCKED, name: "Blocked" }, { id: "lb_house", name: "House" }] }], reads, contacts: { home: [] } };
};

const proofs = [];
const prove = (what, got, expected) => {
  assert.deepEqual(got, expected, what);
  proofs.push(what);
};

async function inBrowser(options, what) {
  const world = await start({ mail: mailOf(), browser: { viewport: { width: 1280, height: 800 }, ...options } });
  const page = await world.context.newPage();
  const wrong = [];
  page.on("pageerror", (error) => wrong.push(error.message));
  page.on("console", (one) => one.text().includes("tinykeys") && wrong.push(one.text()));
  const press = async (...keys) => {
    for (const key of keys) {
      await page.keyboard.press(key);
      await page.waitForTimeout(60);
    }
  };
  const see = {
    /** What the card with the focus is about. */
    card: () => page.evaluate(() => document.activeElement?.closest(".row")?.querySelector(".subject")?.textContent),
    /** Whether what has the focus lies under the bands, or below the window. */
    isInSight: () => page.evaluate(() => {
      const { top, bottom, left, width } = document.activeElement.getBoundingClientRect();
      return bottom <= innerHeight && document.activeElement.contains(document.elementFromPoint(left + width / 2, top + 4));
    }),
    /** Which message has the focus. */
    message: () => page.evaluate(() => [...document.querySelectorAll(".message")].findIndex((one) => one.contains(document.activeElement))),
    at: () => new URL(page.url()).pathname,
    line: () => page.locator(".moved .line p").first().textContent(),
    dialog: () => page.locator("dialog h2").first().textContent(),
    focus: () => page.evaluate(() => document.activeElement?.textContent),
    cards: () => page.locator("main ul > .row").count(),
  };
  try {
    await page.goto(`${APP}/`);
    await page.locator(".row").first().waitFor();
    await what({ page, press, see });
    prove("nothing went wrong in the page", wrong, []);
  } finally {
    await world.stop();
  }
}

async function lists({ page, press, see }) {
  await press("j");
  prove("J goes to the first card", await see.card(), "Letter 12");
  for (let nth = 11; nth > 0; nth -= 1) {
    await press("j");
    await page.waitForTimeout(150);
    prove(`J goes to card ${nth}, in sight`, [await see.card(), await see.isInSight()], [`Letter ${nth}`, true]);
  }
  for (let nth = 2; nth < 13; nth += 1) {
    await press("k");
    await page.waitForTimeout(150);
    prove(`K goes to card ${nth}, in sight`, [await see.card(), await see.isInSight()], [`Letter ${nth}`, true]);
  }
  for (const [key, place] of [["1", "Now"], ["2", "Listen"], ["3", "Desk"], ["4", "Think"], ["a", "Archive"], ["Shift+#", "Trash"], ["Shift+!", "Spam"]]) {
    await press(key);
    prove(`${key} moves to ${place}`, [await see.line(), await see.card()], [`Moved to ${place}: Letter 12`, "Letter 11"]);
    await press("z");
    await page.waitForTimeout(400);
    prove(`Z undoes ${key}`, await see.card(), "Letter 12");
  }
  await press("5");
  prove("5 asks for the day", await see.dialog(), "Which day?");
  await press("Escape");
  prove("Esc gives the focus back to the card", await see.card(), "Letter 12");
  await press("f");
  prove("F flags", await see.line(), "Flagged: Letter 12");
  await press("u");
  prove("U marks", await see.line(), "Marked as unseen: Letter 12");
  await press("l");
  prove("L opens the labels", await see.dialog(), "Labels");
  await press("Escape", "x", "j", "x");
  prove("X chooses", await page.locator(".chooser strong").textContent(), "2 chosen");
  await press("Escape");
  prove("Esc stops choosing", await page.locator(".chooser").count(), 0);
  await press("e");
  prove("E goes to the button", [await see.focus(), await see.isInSight(), await see.cards()], ["Archive these 12", true, 12]);
  await press("e");
  await page.getByText("That’s all the new mail").waitFor();
  prove("the second E archives", await see.line(), "Moved 12 to Archive");
  await press("z");
  await page.locator(".row").first().waitFor();
  for (const [key, to] of [["n", "/now"], ["w", "/waiting/listen"], ["e", "/everything"], ["2", "/waiting/listen"], ["3", "/waiting/desk"], ["4", "/waiting/think"], ["5", "/waiting/later"], ["s", "/"]]) {
    await press("g", key);
    prove(`G ${key} goes to ${to}`, see.at(), to);
  }
  await press("/");
  await page.keyboard.type("gs?");
  prove("/ goes to the search box, and not into it", [see.at(), await page.locator(".find input").inputValue()], ["/everything", "gs?"]);
  await press("Escape");
  const typed = await page.locator(".find input").inputValue();
  await press("g", "s");
  prove("Esc leaves the box as it was, and the keys work again", [typed, see.at()], ["gs?", "/"]);
}

async function inAnEmail({ page, press, see }) {
  const email = async (nth = 0) => {
    await page.goto(`${APP}/threads/home/t3`);
    const frame = page.locator("iframe").nth(nth);
    await frame.waitFor();
    await page.frameLocator("iframe").nth(nth).getByText("More of it.").first().click();
    prove("the click gives the email's frame the focus", await page.evaluate(() => document.activeElement.tagName), "IFRAME");
  };
  await email();
  await press("j");
  prove("J in an email goes to the next message", await see.message(), 1);
  await press("k");
  prove("K goes back", await see.message(), 0);
  await page.waitForTimeout(150);
  prove("the message is in sight", await see.isInSight(), true);
  await press("Enter");
  prove("Enter closes it", await page.locator(".message h2 button").first().getAttribute("aria-expanded"), "false");
  await email();
  await press("g", "s");
  prove("G S in an email goes to Sweep", see.at(), "/");
  await press("j");
  prove("and then J to a card", await see.card(), "Letter 12");
  await email();
  await press("Escape");
  prove("Esc in an email goes back to the list", see.at(), "/");
  await email();
  await press("/");
  await page.keyboard.type("hi");
  prove("/ in an email goes to the search box", await page.locator(".find input").inputValue(), "hi");
  await email();
  await press("Shift+?");
  prove("? in an email opens the list, which has the focus", [await see.dialog(), await page.evaluate(() => document.activeElement.closest("dialog") !== null)], ["Keyboard shortcuts", true]);
  await email();
  await press("a");
  prove("A in an email archives", [see.at(), await see.line()], ["/", "Moved to Archive: Letter 3"]);
}

async function blocking({ page, press, see }) {
  const button = (name) => page.locator(".message").first().getByRole("button", { name, exact: true });
  const open = async () => {
    await page.goto(`${APP}/threads/home/t3`);
    await button("Block").waitFor();
  };
  await open();
  await button("Block").focus();
  await press("j");
  prove("J goes on from “Block” to the next message", await see.message(), 1);
  await button("Block").focus();
  await press("Enter");
  const title = await see.dialog();
  await press("a", "z", "j");
  prove("no key reaches the thread behind the dialog", [title, await see.dialog(), see.at()], ["Block Someone", "Block Someone", "/threads/home/t3"]);
  await press("Escape");
  prove("Esc closes only the dialog", [await page.locator("dialog[open]").count(), see.at(), await see.focus()], [0, "/threads/home/t3", "Block"]);
  await button("someone@example.com").focus();
  await press("Enter");
  prove("Enter on the address opens the contact", await see.dialog(), "Add to contacts");
  await press("Escape");
  await button("Block").focus();
  await press("Enter");
  await page.locator("dialog .end button").click();
  await page.locator(".row").first().waitFor();
  prove("blocking moves the thread", [see.at(), await see.line()], ["/", "Blocked “Someone”. Moved to Spam: Letter 3"]);
  await press("z");
  await page.waitForTimeout(400);
  prove("Z takes back both", [await see.line(), await see.cards()], ["Unblocked “Someone”. Moved back to Sweep: Letter 3", 12]);
  await open();
  prove("and nobody is blocked any more", await button("Unblock").count(), 0);
}

async function listOfKeys({ page, press, see }, name) {
  const isPhone = name.startsWith("phone");
  if (isPhone) {
    await page.getByRole("button", { name: "Menu" }).click();
    prove("the menu leaves the list out where there are only fingers", await page.getByRole("button", { name: "Keyboard shortcuts" }).isVisible(), false);
    await press("Escape", "Shift+?");
  } else {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  }
  prove("the list opens", await see.dialog(), "Keyboard shortcuts");
  if (folder) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(folder, `built-${name}.png`) });
  }
  await page.getByRole("switch").click();
  await press("Escape", "j");
  prove("with the switch off, no key works", await see.card(), undefined);
  await page.reload();
  await page.locator(".row").first().waitFor();
  await press("j");
  prove("nor after a reload", await see.card(), undefined);
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await page.getByRole("switch").click();
  await press("Escape", "j");
  prove("and with it on they do again", await see.card(), "Letter 12");
}

(async () => {
  await inBrowser({}, lists);
  await inBrowser({}, inAnEmail);
  await inBrowser({}, blocking);
  for (const colorScheme of ["light", "dark"]) {
    await inBrowser({ colorScheme, deviceScaleFactor: 2 }, (one) => listOfKeys(one, `mac-${colorScheme}`));
    await inBrowser(
      { colorScheme, deviceScaleFactor: 2, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
      (one) => listOfKeys(one, `phone-${colorScheme}`),
    );
  }
  console.log(`${proofs.length} things are as they should be`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
