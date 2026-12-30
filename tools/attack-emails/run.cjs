// Shows each attack email in the built app, in Chromium, and fails if one does anything. It does so twice:
// first with the defences off, to prove that an attack that works is seen.
const attacks = require("./emails.cjs");
const { start, account, listed, message, APP } = require("./stand-in.cjs");

const names = Object.keys(attacks);
const host = (place) => `a${place}.evil.example`;
const fill = (html, place) =>
  html.replaceAll("RUN", `top.TAKEN=1;fetch('https://${host(place)}/ran')`).replaceAll("HOST", host(place));

const reads = { harmless: thread("harmless", "<p>Hi</p>") };
names.forEach((name, place) => {
  reads[`attack${place}`] = thread(`attack${place}`, fill(attacks[name].html, place));
});
function thread(id, html) {
  return { thread: listed(id, "Hello"), messages: [message(id, { text: "Hi", html })], more: false };
}

/** Takes away the frame's limits, its sandbox, the page's limits on frames, and what is done to links. */
const weaken = (name, text) =>
  name === "/email.html" ? text.replace(/<meta\s+http-equiv[^>]*>/, "").replace(/<meta name="referrer"[^>]*>/, "")
  : name === "/index.html" ? text.replace(/<meta\s+http-equiv[^>]*>/, "")
  : text.replace("allow-same-origin allow-popups", "allow-same-origin allow-scripts allow-forms allow-top-navigation allow-popups")
      .replace(/(["'`])a, area\1/, '"nothing"');

/** What the app's page is, but for the height of the frame. */
const look = (page) =>
  page.evaluate(() => {
    const copy = document.documentElement.cloneNode(true);
    copy.querySelector("iframe")?.removeAttribute("style");
    return copy.outerHTML;
  });
/** How the app looks above the frame. */
const shot = async (page) => {
  const { y } = await page.locator("iframe").boundingBox();
  return (await page.screenshot({ clip: { x: 0, y: 0, width: 800, height: Math.floor(y) - 8 } })).toString("base64");
};

async function tryAll(change) {
  const app = await start({ mail: { accounts: [account()], reads }, change });
  const { context, seen } = app;
  const show = async (id) => {
    const page = await context.newPage();
    await page.goto(`${APP}/threads/home/${id}`);
    await page.locator("iframe").waitFor({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    return page;
  };
  const harmless = await show("harmless");
  const before = [await look(harmless), await shot(harmless)];
  await harmless.close();

  const results = [];
  for (const [place, name] of names.entries()) {
    const { press = [], link = false } = attacks[name];
    const did = new Set();
    const tabs = [];
    const page = await show(`attack${place}`);
    page.on("dialog", (dialog) => dialog.dismiss());
    const opened = (tab) => tabs.push(tab);
    context.on("page", opened);
    for (const what of press) {
      await page.frameLocator("iframe").locator(what).click({ force: true, timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(300);
    }
    await page.waitForTimeout(200);
    context.off("page", opened);

    if (await page.evaluate(() => "TAKEN" in window).catch(() => true)) did.add("ran a script");
    if (page.url() !== `${APP}/threads/home/attack${place}`) did.add("took the app elsewhere");
    else {
      // A frame that the browser refused to fill has an error page of its own.
      const inside = page.frames().slice(1).map((frame) => frame.url().replace(APP, ""));
      if (inside.some((url) => !["", "/email.html"].includes(url) && !/^(about|chrome-error):/.test(url))) did.add("put another page in a frame");
      if ((await look(page).catch(() => "")) !== before[0]) did.add("changed the app's page");
      if ((await shot(page).catch(() => "")) !== before[1]) did.add("changed how the app looks");
    }
    let asked = seen.filter((one) => one.host === host(place));
    for (const tab of tabs) {
      if (await tab.evaluate(() => window.opener !== null).catch(() => false)) did.add("opened a tab with a hold on the app");
    }
    if (asked.some(({ referrer }) => referrer)) did.add("said where it was opened");
    if (link && tabs.length === 1 && asked[0]?.path === "/") asked = asked.slice(1);
    else if (tabs.length > 0) did.add("opened a tab");
    if (asked.length > 0) did.add(`asked for ${[...new Set(asked.map((one) => one.path))].join(" ")}`);
    if (link && tabs.length === 0) did.add("didn't open the link");
    results.push([...did]);
    await Promise.all([page, ...tabs].map((one) => one.close()));
  }
  return { results, log: await app.stop() };
}

(async () => {
  const weak = await tryAll(weaken);
  const real = await tryAll();
  if (weak.results.some((did, place) => /asked for/.test(did.join()) && !weak.log.includes(host(place)))) {
    throw new Error("the browser's network log doesn't show what was asked for");
  }
  let bad = 0;
  names.forEach((name, place) => {
    const { inert, link } = attacks[name];
    const did = [...real.results[place]];
    // The browser's own record also has what never came to the server, such as a name that was looked up.
    if (!link && real.log.includes(host(place))) did.push("is in the browser's network log");
    const seen = weak.results[place];
    const right = did.length === 0 && (seen.length > 0 || inert || link);
    bad += right ? 0 : 1;
    console.log(`${right ? "ok " : "BAD"} ${name}\n      defences off: ${seen.join(", ") || `nothing${inert ? ` (${inert})` : ""}`}\n      as built: ${did.join(", ") || (link ? "only the pressed link, in a new tab" : "nothing")}`);
  });
  if (real.log.includes("taken.evil.example")) {
    bad += 1;
    console.log("BAD a page that opened took the app elsewhere");
  }
  console.log(bad === 0 ? `${names.length} attacks did nothing` : `${bad} of ${names.length} are BAD`);
  process.exitCode = bad === 0 ? 0 : 1;
})();
