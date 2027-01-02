// This logs in to the app in a real browser, and then finds, opens, marks and moves a made-up email, as a user would.
//
// rdk answers in the place of Cognito's login pages, and gives the app the real token of core's test login `web`. So
// the app's own login and core's real API are tested, and Cognito's pages and passkeys are not. Never print the token,
// or anything with it in it: anyone can read the log of this repository.
//
// It has to pass whatever an earlier run left behind, as rdk tries it once more if it fails. So it looks for the email in
// Everything, which has it whatever its place, and goes by the place that it finds.
import { expect as plainly, type Page, test } from "../../rdk-managed/browser-tests/rdk.ts";

// Core's tests after a deployment put this one email in the made-up account of the login `web`, and nothing else. Its
// words are in internal/madeup in jmail-core. Core's own test looks for it in Everything, so never leave it in Trash or Spam.
const SUBJECT = "The kettle is on";
const TEXT = "Tea is at four, and the blue teapot is yours.";

// Core can take some seconds to start.
const WAIT = 15_000;
const expect = plainly.configure({ timeout: WAIT });
test.use({ actionTimeout: WAIT });

/** The email in the list that shows. */
const emailIn = (page: Page) =>
  page.getByRole("listitem").filter({ has: page.getByRole("link", { name: SUBJECT }) });

/** Waits until core has done a change, which has these words in its JSON. The app shows a change before that. */
async function changed(page: Page, words: string): Promise<void> {
  const answer = await page.waitForResponse((response) => {
    const request = response.request();
    return request.url().endsWith("/threads:modify") && !!request.postData()?.includes(words);
  });
  expect(answer.status()).toBe(200);
}

/** Does what makes the app search, and gives what it sent and what core answered. */
async function searched(page: Page, press: () => Promise<void>) {
  const answer = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().endsWith("/search"),
  );
  await press();
  const reply = await answer;
  expect(reply.status()).toBe(200);
  const found = JSON.stringify(await reply.json());
  return { sent: reply.request().postData() ?? "", isNothing: found.includes('"results":[]') };
}

/**
 * Searches for the email, and checks that the page shows what core answers. Core may have stored the email before it had an
 * index to search, and then it finds nothing. So that is right too, as long as the page says so.
 */
async function search(page: Page): Promise<void> {
  const box = page.getByRole("searchbox", { name: "Search all mail" });
  await box.fill(SUBJECT);
  const { isNothing } = await searched(page, () => box.press("Enter"));
  await expectFound(page, isNothing);
  if (isNothing) {
    return;
  }
  await emailIn(page).getByRole("link").click();
  await expect(page.getByRole("heading", { name: SUBJECT })).toBeVisible();
  await page.getByRole("link", { name: "Search", exact: true }).click();
  await expect(box).toHaveValue(SUBJECT);
}

/** Nothing else is in the account. */
async function expectFound(page: Page, isNothing: boolean): Promise<void> {
  if (isNothing) {
    await expect(page.getByText("No email matches this")).toBeVisible();
  }
  await expect(emailIn(page)).toHaveCount(isNothing ? 0 : 1);
}

/** Searches again, in all places where an earlier run may have left the email. */
async function filter(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: "Place: Any place" }).click();
  const dialog = page.getByRole("dialog", { name: "Place" });
  const places = ["Sweep", "Now", "Listen", "Desk", "Think", "Archive"];
  for (const name of places) {
    await dialog.getByRole("checkbox", { name }).check();
  }
  const { sent, isNothing } = await searched(page, () =>
    dialog.getByRole("button", { name: "Done" }).click(),
  );
  expect(sent).toContain('"filters":{"places":["inbox","now","listen","desk","think","archive"]}');
  await expect(page.getByRole("button", { name: "Place: 6 places" })).toBeVisible();
  await expectFound(page, isNothing);
}

test("someone logs in, and reads and moves an email", async ({ page, login, problems }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  const sent = page.waitForRequest((request) => request.url().startsWith(`${login.address}/`));
  await page.getByRole("button", { name: "Log in" }).click();
  await sent;

  const tabs = page.getByRole("navigation", { name: "Lists" });
  await tabs.getByRole("link", { name: "Everything" }).click();
  const email = emailIn(page);
  await expect(email).toHaveCount(1);

  await search(page);
  await filter(page);
  await tabs.getByRole("link", { name: "Everything" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Everything" })).toBeAttached();

  await email.getByRole("link").click();
  await expect(page.getByRole("heading", { name: SUBJECT })).toBeVisible();
  const words = page.getByTitle(/^Message from /).contentFrame();
  await expect(words.getByText(TEXT)).toBeVisible();

  // Opening it has marked it seen, or is about to. The app sends the changes to a thread in order, so this comes last.
  const unseen = changed(page, '"seen":false');
  // The first is that of the thread. The email has one too.
  await page.getByRole("button", { name: "Mark unseen" }).first().click();
  await unseen;
  await expect(email.getByText("Unseen", { exact: true })).toBeVisible();

  const isAtDesk = await email.getByText("In Desk", { exact: true }).isVisible();
  const [name, place] = isAtDesk ? ["Think", "think"] : ["Desk", "desk"];
  await email.getByRole("button", { name: "Move" }).click();
  const moved = changed(page, `"place":"${place}"`);
  await email.getByRole("group", { name: "Move to" }).getByRole("button", { name }).click();
  await moved;

  // From the start, so that this is what core has, and not what the app remembers.
  await page.goto(`/waiting/${place}`);
  await expect(emailIn(page)).toHaveCount(1);
  await expect(emailIn(page).getByText("Unseen", { exact: true })).toBeVisible();

  expect(await problems()).toEqual([]);

  await page.getByRole("button", { name: "Menu" }).click();
  // It goes by the login pages, and they send the browser back to a new page, which has nothing left to log in with.
  const back = page.waitForEvent("load");
  await page.getByRole("button", { name: "Log out" }).click();
  await back;
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  expect(await problems()).toEqual([]);
});
