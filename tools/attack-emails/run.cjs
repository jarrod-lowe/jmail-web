// Shows each attack email in the built app, in Chromium, and fails if one does anything. It does so with each of the
// frames that an email can have, and twice: first with the defences off, to prove that an attack that works is seen.
const attacks = require("./emails.cjs");
const { start, account, listed, message, APP, DOT } = require("./stand-in.cjs");

const names = Object.keys(attacks);
const host = (place) => `a${place}.evil.example`;
const hostOf = (id) => host(id.replace("attack", ""));
const fill = (html, place) =>
  html.replaceAll("RUN", `top.TAKEN=1;fetch('https://${host(place)}/ran')`).replaceAll("HOST", host(place));

const LOGO = `<img alt="Logo" data-file="logo">`;
const REMOTE = `<img alt="Ferry" data-remote-src="https://HOST/asked-for.png">`;
/** What the frame may show in each state. Each email has these pictures after what is its own. */
const states = {
  "no pictures": { more: REMOTE },
  "attached pictures": { more: LOGO + REMOTE },
  "all pictures": { more: LOGO + REMOTE, press: true },
};

function mail({ more }) {
  const reads = { harmless: thread("harmless", fill(`<p>Hi</p>${more}`, "harmless")) };
  names.forEach((name, place) => {
    reads[`attack${place}`] = thread(`attack${place}`, fill(attacks[name].html + more, place));
  });
  return { accounts: [account()], reads };
}
function thread(id, html) {
  return { thread: listed(id, "Hello"), messages: [message(id, { text: "Hi", html })], more: false };
}

/** Takes away the frame's limits, its sandbox, the page's limits on frames, and what is done to links. */
const weaken = (name, text) =>
  /^\/email.*\.html$/.test(name) ? text.replace(/<meta\s+http-equiv[^>]*>/, "").replace(/<meta name="referrer"[^>]*>/, "")
  : name === "/index.html" ? text.replace(/<meta\s+http-equiv[^>]*>/, "")
  : text.replace("allow-same-origin allow-popups", "allow-same-origin allow-scripts allow-forms allow-top-navigation allow-popups")
      .replace(/(["'`])(a, area|meta, link)\1(?=\)\))/g, '"nothing"')
      .replace(/(["'`])Content-Security-Policy\1/, '"nothing"').replace(/(["'`])no-referrer\1/, '"unsafe-url"');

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

/** Says whether two pictures are the same to an eye. The round corner of a higher card can differ by a hair. */
const alike = (page, pictures) =>
  page.evaluate(async (both) => {
    const [one, other] = await Promise.all(both.map(async (text) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))]));
      const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d");
      canvas.drawImage(image, 0, 0);
      return canvas.getImageData(0, 0, image.width, image.height).data;
    }));
    return one.length === other.length && one.every((value, place) => Math.abs(value - other[place]) <= 2);
  }, pictures);

async function tryAll(state, change) {
  const app = await start({ mail: mail(state), files: { logo: { ...DOT, name: "logo.png" } }, change });
  const { context, seen } = app;
  const show = async (id) => {
    const page = await context.newPage();
    await page.goto(`${APP}/threads/home/${id}`);
    await page.locator("iframe").waitFor({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    if (state.press) {
      if (seen.some(({ host }) => host === hostOf(id))) throw new Error(`${id} asked for something before the press`);
      await page.getByRole("button", { name: "Show pictures" }).click();
      await page.waitForTimeout(400);
    }
    return page;
  };
  const harmless = await show("harmless");
  const before = [await look(harmless), await shot(harmless)];
  await harmless.close();
  const judge = await context.newPage();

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
      if (inside.some((url) => !["", "/email.html", "/email-pictures.html"].includes(url) && !/^(about|chrome-error):/.test(url))) did.add("put another page in a frame");
      if ((await look(page).catch(() => "")) !== before[0]) did.add("changed the app's page");
      if (!(await alike(judge, [await shot(page), before[1]]).catch(() => false))) did.add("changed how the app looks");
    }
    let asked = seen.filter((one) => one.host === host(place));
    for (const tab of tabs) {
      if (await tab.evaluate(() => window.opener !== null).catch(() => false)) did.add("opened a tab with a hold on the app");
    }
    if (asked.some(({ referrer }) => referrer)) did.add("said where it was opened");
    if (state.press) {
      if (!asked.some(({ path }) => path === "/asked-for.png")) did.add("didn't show the pictures");
      asked = asked.filter(({ as }) => as !== "image");
    }
    if (link && tabs.length === 1 && asked[0]?.path === "/") asked = asked.slice(1);
    else if (tabs.length > 0) did.add("opened a tab");
    if (asked.length > 0) did.add(`asked for ${[...new Set(asked.map((one) => one.path))].join(" ")}`);
    if (link && tabs.length === 0) did.add("didn't open the link");
    if (state.more.includes(LOGO) && !app.fetched.some(({ path }) => path === `/attack${place}/logo`)) did.add("didn't show the attached picture");
    results.push([...did]);
    await Promise.all([page, ...tabs].map((one) => one.close()));
  }
  return { results, log: await app.stop() };
}

async function tryState(name, state) {
  // With the defences off, only pictures would be left out if the user had asked for them, so the user doesn't.
  const [weak, real] = await Promise.all([tryAll({ ...state, press: false }, weaken), tryAll(state)]);
  if (weak.results.some((did, place) => /asked for/.test(did.join()) && !weak.log.includes(host(place)))) {
    throw new Error("the browser's network log doesn't show what was asked for");
  }
  let bad = 0;
  console.log(`\nWith ${name}:`);
  names.forEach((attack, place) => {
    const { inert, link } = attacks[attack];
    const did = [...real.results[place]];
    // The browser's own record also has what never came to the server, such as a name that was looked up.
    if (!link && !state.press && real.log.includes(host(place))) did.push("is in the browser's network log");
    const seen = weak.results[place];
    const right = did.length === 0 && (seen.length > 0 || inert || link);
    bad += right ? 0 : 1;
    const nothing = state.press ? "only pictures, which aren't told from where" : "nothing";
    console.log(`${right ? "ok " : "BAD"} ${attack}\n      defences off: ${seen.join(", ") || `nothing${inert ? ` (${inert})` : ""}`}\n      as built: ${did.join(", ") || (link ? "only the pressed link, in a new tab" : nothing)}`);
  });
  if (real.log.includes("taken.evil.example")) {
    bad += 1;
    console.log("BAD a page that opened took the app elsewhere");
  }
  return bad;
}

(async () => {
  const counts = [];
  for (const [name, state] of Object.entries(states)) counts.push([name, await tryState(name, state)]);
  console.log("");
  for (const [name, bad] of counts) console.log(`With ${name}: ${bad === 0 ? `${names.length} attacks did nothing` : `${bad} of ${names.length} are BAD`}`);
  process.exitCode = counts.some(([, bad]) => bad > 0) ? 1 : 0;
})();
