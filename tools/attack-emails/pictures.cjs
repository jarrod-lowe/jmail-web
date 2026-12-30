// Proves in Chromium what the user sees of an email's pictures and files, with an invented newsletter in the built app.
// With a folder, it also puts screenshots there.
const assert = require("node:assert/strict");
const path = require("node:path");
const { start, account, listed, message, APP } = require("./stand-in.cjs");

const [folder] = process.argv.slice(2);
const drawing = (body) => ({ type: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" ${body}</svg>` });
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj
trailer<</Root 1 0 R>>
%%EOF`;
const files = {
  logo: { ...drawing(`width="260" height="44"><text x="130" y="33" text-anchor="middle" font-family="serif" font-weight="bold" font-size="32" fill="#fff">The Morning Tide</text>`), name: "logo.svg" },
  timetable: { type: "application/pdf", body: PDF, name: "summer-timetable.pdf" },
  prices: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body: "made up", name: "prices.xlsx" },
};
const web = {
  "pictures.morningtide.example/ferry": drawing(`width="600" height="260" viewBox="0 0 600 260"><path fill="#8fd0ee" d="M0 0h600v260H0z"/><path fill="#2f86a9" d="M0 120h600v90H0z"/><path fill="#fff" d="M200 90h170l30 40H180z"/><path fill="#e8d5a3" d="M0 205h600v55H0z"/>`),
};
const html = `<div><div><style>@scope{h1{margin:0;padding:24px;background-color:#0b5e66;text-align:center;line-height:1}}</style>
<div class="mail-body" style="margin:0;background-color:#ffffff;color:#1f1f1f;font-family:Arial,sans-serif">
<h1><img alt="The Morning Tide" data-file="logo" width="260" height="44"></h1>
<div style="padding:20px"><h3 style="margin:0 0 16px">Ferries move to the summer timetable</h3>
<img alt="Ferry at the wharf" data-remote-src="http://pictures.morningtide.example/ferry" loading="lazy" style="width:100%;height:auto">
<p style="margin:16px 0 0">Boats leave every half hour from Monday.</p></div></div></div></div>`;
const file = (id, role, size) => ({ id, role, size, mediaType: files[id].type, name: files[id].name });
const letter = message("news", { text: "", html }, {
  participants: [
    { role: "from", kind: "email", value: "news@morningtide.example", name: "The Morning Tide" },
    { role: "to", kind: "email", value: "sam@example.com" },
  ],
  files: [file("logo", "inline", 900), file("timetable", "attachment", 240_000), file("prices", "attachment", 18_000)],
  fileCount: 3,
});
/** Its margins must not be cut off. */
const plain = message("plain", { text: "", html: "<p>Hi</p>" });
const mail = {
  accounts: [account()],
  reads: { news: { thread: listed("news", "Sunday edition"), messages: [letter], more: false }, plain: { thread: listed("plain", "Hello"), messages: [plain], more: false } },
};

const proofs = [];
const prove = (what, got, expected) => {
  assert.deepEqual(got, expected, what);
  proofs.push(what);
};
/** The pictures that show, each with how wide it really is. */
const pictures = (page) =>
  page.evaluate(() => [...document.querySelector("iframe").contentDocument.images].map((one) => [one.alt, one.naturalWidth]));
const until = (page, name) =>
  page.waitForFunction((alt) => [...document.querySelector("iframe")?.contentDocument?.images ?? []].some((one) => one.alt === alt && one.naturalWidth > 0), name);
/** How high the frame is, and what is in it. */
const heights = (page) =>
  page.evaluate(() => {
    const frame = document.querySelector("iframe");
    return [frame.clientHeight, Math.ceil(frame.contentDocument.body.getBoundingClientRect().height)];
  });

async function tryOne(name, browser) {
  // Core is slow here, so that what shows before its links do can be seen.
  const app = await start({ mail, files, web, slow: 700, channel: "chromium", browser: { ...browser, deviceScaleFactor: 2, acceptDownloads: true } });
  const { context, seen, fetched, linked } = app;
  const shoot = (page, when) => folder && page.screenshot({ path: path.join(folder, `built-${name}-${when}.png`), fullPage: true });
  const page = await context.newPage();
  await page.goto(`${APP}/threads/home/news`);

  await page.frameLocator("iframe").getByText("Boats leave").waitFor();
  prove("the text shows before the links are there", [fetched.length, await pictures(page)], [0, []]);
  // Notes each height that the page has from now on.
  await page.evaluate(() => {
    window.lowest = Infinity;
    window.steps = history.length;
    const look = () => {
      window.lowest = Math.min(window.lowest, document.querySelector("iframe")?.clientHeight ?? 0);
      requestAnimationFrame(look);
    };
    look();
  });
  const [first] = await heights(page);
  await until(page, "The Morning Tide");
  await page.waitForTimeout(500);
  prove("then the attached picture shows by itself, and nothing remote is asked for", [await pictures(page), seen], [[["The Morning Tide", 260]], []]);
  // The picture may be lower than the words that stood for it.
  prove("the frame was never lower than the email while it changed", await page.evaluate(() => window.lowest) >= Math.min(first, (await heights(page))[1]), true);
  await shoot(page, "before");

  // The browser itself refuses it, and not only the app.
  await page.evaluate(() => {
    const inside = document.querySelector("iframe").contentDocument;
    inside.body.insertAdjacentHTML("beforeend", `<p id="extra" style="background:url(https://pictures.morningtide.example/css)"><img src="https://pictures.morningtide.example/img"></p>`);
  });
  await page.waitForTimeout(300);
  prove("the browser refuses a remote picture that is put in the frame", seen, []);
  await page.evaluate(() => document.querySelector("iframe").contentDocument.querySelector("#extra").remove());

  const links = linked.length;
  await page.getByRole("button", { name: "Show pictures" }).click();
  await until(page, "Ferry at the wharf");
  await page.waitForTimeout(300);
  prove("after the press the remote picture shows too, by https, and isn't told from where",
    [await pictures(page), seen.map(({ host, path: at, referrer }) => [host, at, referrer])],
    [[["The Morning Tide", 260], ["Ferry at the wharf", 600]], [["pictures.morningtide.example", "/ferry", undefined]]]);
  prove("it has new links for its attached pictures", linked.length, links + 1);
  const [high, inside] = await heights(page);
  prove("the frame is as high as the email", high, inside);
  prove("the Back button has no more steps", await page.evaluate(() => history.length - window.steps), 0);
  prove("the button is gone", await page.getByRole("button", { name: "Show pictures" }).count(), 0);
  await shoot(page, "after");

  const [tab] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: /timetable/ }).click()]);
  await tab.waitForURL(/^https:\/\/files\.example\.com\/news\/timetable/);
  prove("a PDF opens in a new tab, with no hold on the app", [await tab.evaluate(() => window.opener), page.url()], [null, `${APP}/threads/home/news`]);
  await tab.close();

  await page.evaluate(() => { window.same = true; });
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /prices/ }).click()]);
  await page.waitForTimeout(300);
  prove("a spreadsheet is saved, and the app stays", [saved.suggestedFilename(), context.pages().length, page.url(), await page.evaluate(() => window.same)], ["prices.xlsx", 1, `${APP}/threads/home/news`, true]);

  await page.getByRole("button", { name: /^The Morning Tide/ }).click();
  await page.getByRole("button", { name: /^The Morning Tide/ }).click();
  await until(page, "Ferry at the wharf");
  prove("the pictures still show when the email is closed and opened again", (await pictures(page)).map(([, wide]) => wide), [260, 600]);

  await page.goto(`${APP}/threads/home/plain`);
  await page.frameLocator("iframe").getByText("Hi").waitFor();
  await page.waitForTimeout(300);
  const [frame, whole] = await page.evaluate(() => {
    const one = document.querySelector("iframe");
    return [one.clientHeight, one.contentDocument.documentElement.scrollHeight];
  });
  prove("the margins of an email aren't cut off", [frame, frame > 50], [whole, true]);
  await app.stop();
}

(async () => {
  await tryOne("phone-light", { viewport: { width: 390, height: 844 }, colorScheme: "light" });
  await tryOne("mac-dark", { viewport: { width: 900, height: 900 }, colorScheme: "dark" });
  for (const what of new Set(proofs)) console.log(`ok  ${what}`);
  console.log(`${new Set(proofs).size} things proved, on a phone's width and a Mac's`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
