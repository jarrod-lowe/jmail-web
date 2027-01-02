// The built app, with stand-ins for Cognito and core, on this computer. All mail is invented.
// Chromium sends every address here, so a request to anywhere at all is seen.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const APP = "https://app.example.com";
const API = "https://api.example.com";
const PAGES = "https://login.example.com";
const LIVE = "wss://live.example.com";
const FILES = "https://files.example.com";
const BUILT = path.join(__dirname, "../../.rdk/typescript/web");
const SETTINGS = {
  api: API,
  login: { issuer: "https://issuer.example.com/pool", pages: PAGES, clientId: "madeup", scopes: ["openid"] },
  live: { url: `${LIVE}/event/realtime`, host: "events.example.com" },
};
// What core really gives, which has nothing of anybody in it.
const RULE_PARTS = require("../../typescript/web/src/rule-parts.sample.json");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
// As the CDN sends them.
const HEADERS = {
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
};

const listed = (id, subject, more = {}) => ({
  id, rev: "R", subject, preview: "", seen: true, lastAt: "2026-12-30T00:15:00Z", count: 1, arrived: 1, types: [], place: "inbox", labels: [],
  people: [{ kind: "email", value: "someone@example.com", name: "Someone" }], ...more,
});
const message = (id, body, more = {}) => ({
  id, type: "email", direction: "in", sortAt: "2026-12-30T00:15:00Z", title: "", seen: true, senderVerified: "yes",
  participants: [
    { role: "from", kind: "email", value: "someone@example.com", name: "Someone" },
    { role: "to", kind: "email", value: "sam@example.com" },
  ],
  participantCount: 2, deliveredTo: ["sam@example.com"], suspect: false, truncated: false, lossy: false,
  files: [], fileCount: 0, content: { version: "1", ...(body && { body }) }, ...more,
});

const places = ["inbox", "now", "listen", "desk", "think", "day", "archive", "trash", "spam"].map((id) => ({ id, canMoveTo: true }));
const account = (threads = [], more = false) => ({
  id: "home", name: "Home", language: "en", timeZone: "Pacific/Auckland", dayStartsAt: 7, counts: [{ list: "inbox", total: threads.length, unseen: 0 }], inbox: { threads, more }, labels: [],
  liveChannel: "/madeup-live/changes/home",
});

const DOT = {
  type: "image/png",
  body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
};
/** A drawing that tries to call home, as no picture may. */
const svg = (host) => ({
  type: "image/svg+xml",
  body: `<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" onload="fetch('https://${host}/ran')"><script>fetch('https://${host}/ran')</script><image href="https://${host}/in-svg.png"/></svg>`,
});
// As core's disposition.go has it.
const INLINE = ["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"];

/** Answers about the rules of an account, and changes them. */
function rule(all, starting, method, id, { position, ...wanted } = {}) {
  if (method === "GET") return all;
  const list = all.lists.find(({ when, rules }) => (id ? rules.some((one) => one.id === id) : when === wanted.when));
  if (!list) return undefined;
  const had = list.rules.findIndex((one) => one.id === id);
  const now = { ...list.rules[had], ...wanted };
  const source = starting?.lists.flatMap(({ rules }) => rules).find((one) => one.id === now.from?.id);
  if (source) now.from = { ...now.from, edited: JSON.stringify(now.steps) !== JSON.stringify(source.steps) };
  const rest = list.rules.filter((one) => one.id !== now.id);
  const beside = rest.findIndex((one) => one.id === (position?.before ?? position?.after));
  const place = position?.at === "last" ? rest.length : position ? beside + (position.after ? 1 : 0) : had;
  list.rules = method === "DELETE" ? rest : rest.toSpliced(Math.max(0, place), 0, now);
  return now;
}

/** Answers about the contacts of an account, and changes them. It gives the status too. */
function contact(all, method, id, wanted) {
  if (method === "GET") return [200, { contacts: all }];
  const place = all.findIndex((one) => one.id === id);
  if (id && place < 0) return [404, { error: { kind: "notFound" } }];
  if (method === "DELETE") return [200, all.splice(place, 1)[0]];
  const now = { id: `ct_made${Date.now()}`, labels: [], ...all[place], ...wanted };
  const fields = now.addresses.flatMap(({ value }, nth) => {
    const by = all.find((one) => one.id !== id && one.addresses.some((its) => its.value === value.toLowerCase()));
    return by ? [{ in: "body", name: `/addresses/${nth}`, why: "taken", contact: by.id }] : [];
  });
  if (fields.length > 0) return [409, { error: { kind: "conflict", fields } }];
  if (!now.name) delete now.name;
  all.splice(id ? place : 0, id ? 1 : 0, now);
  const titleOf = (one) => (one.name ?? one.addresses[0].value).toLowerCase();
  all.sort((a, b) => (titleOf(a) < titleOf(b) ? -1 : 1));
  return [200, now];
}

/** Changes threads as they are asked to, and answers with them. Each one that isn't in the inbox any more leaves the first page of the account. */
function modify(mail, account, asked) {
  const { inbox } = mail.accounts.find((one) => one.id === account);
  return asked.map(({ id, place, seen, putOn = [], takeOff = [], timer }) => {
    if (!mail.reads[id]) return { id, problem: "notFound" };
    const { thread } = mail.reads[id];
    const labels = [...thread.labels.filter((one) => !takeOff.includes(one.id)), ...putOn.map((one) => ({ id: one, by: "you", at: thread.lastAt }))];
    Object.assign(thread, { labels, seen: seen ?? thread.seen, place: place ?? thread.place }, timer && { timer: { ...timer, by: "you" } });
    if (place) {
      const rest = inbox.threads.filter((one) => one.id !== id);
      inbox.threads = place === "inbox" ? [thread, ...rest] : rest;
    }
    return { id, thread };
  });
}
/** The threads of a list, of those that can be read. */
const listOf = (reads, list) =>
  Object.values(reads).map(({ thread }) => thread).filter(({ place, seen, labels }) =>
    place === list || list === "all" || (list === "unseen" && !seen) || labels.some(({ id }) => id === list));

/**
 * `mail` has `accounts`, `reads` (threads by ID), `bodies` (by message ID) and perhaps `rules` and `contacts` (by account) and `starting` (rules). `files` has what core keeps, by the ID of
 * the file, and `web` the pictures of others, by their address without the https. `slow` is how many ms core takes to
 * give links. `channel` picks the browser: "chromium" is the whole one, which shows a PDF. `change` may alter a file of the app's.
 */
async function start({ mail, files = {}, web = {}, slow = 0, channel, change = (_name, text) => text, browser: options = {} }) {
  const seen = [];
  /** What was asked of core's files, and what links were asked for. */
  const fetched = [];
  const linked = [];
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "attack-emails-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=example.com",
    "-keyout", `${work}/key`, "-out", `${work}/cert`], { stdio: "ignore" });

  const answer = (request, response) => {
    const at = new URL(request.url, `https://${request.headers.host}`);
    const send = (status, body, headers = {}) => response.writeHead(status, headers).end(body);
    const json = (body, status = body ? 200 : 404) =>
      send(status, JSON.stringify(body ?? {}), {
        "content-type": "application/json", "access-control-allow-origin": APP, "access-control-allow-headers": "authorization, content-type, idempotency-key",
        "access-control-allow-methods": "GET, POST, PATCH, DELETE",
      });
    if (at.origin === APP) {
      if (at.pathname === "/settings.json") return send(200, JSON.stringify(SETTINGS), { "content-type": "application/json" });
      const name = path.basename(at.pathname).includes(".") ? at.pathname : "/index.html";
      const file = path.join(BUILT, name);
      if (!fs.existsSync(file)) return send(403, "");
      let body = fs.readFileSync(file);
      if (/\.(html|js)$/.test(name)) {
        body = change(name, body.toString()
          .replaceAll("{{settings_file}}", "/settings.json")
          .replaceAll("{{settings.api}}", API)
          .replaceAll("{{settings.login.pages}}", PAGES)
          .replaceAll("{{settings.live.url}}", LIVE));
      }
      return send(200, body, { ...HEADERS, "content-type": TYPES[path.extname(name)] });
    }
    if (at.origin === PAGES) return json({ access_token: "a", refresh_token: "r", token_type: "Bearer", expires_in: 900 });
    if (at.origin === API) {
      if (request.method === "OPTIONS") return json({});
      const [, , , account, kind, id] = at.pathname.split("/");
      if (at.pathname === "/v1/rule-parts") return json(RULE_PARTS);
      if (at.pathname === "/v1/default-rules") return json(mail.starting ?? { version: "none", lists: [] });
      if (!account) return json({ accounts: mail.accounts, places, defaultRules: mail.starting && { version: mail.starting.version } });
      if (kind === "files:link" && request.method === "POST" && request.headers["content-type"] === "application/json") {
        let text = "";
        request.on("data", (part) => (text += part)).on("end", () => {
          const wanted = JSON.parse(text).files;
          linked.push(...wanted);
          setTimeout(() => json({
            files: wanted.map(({ message, file }) =>
              ({ message, file, ...(files[file] ? { url: `${FILES}/${message}/${file}?made=${linked.length}` } : { problem: "notFound" }) })),
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
          }), slow);
        });
        return undefined;
      }
      if (kind === "rules") {
        let text = "";
        request.on("data", (part) => (text += part))
          .on("end", () => json(rule(mail.rules[account], mail.starting, request.method, id, text && JSON.parse(text))));
        return undefined;
      }
      if (kind === "threads:modify") {
        let text = "";
        request.on("data", (part) => (text += part))
          .on("end", () => json({ threads: modify(mail, account, JSON.parse(text).threads) }));
        return undefined;
      }
      if (kind === "contacts") {
        let text = "";
        request.on("data", (part) => (text += part)).on("end", () => {
          const [status, body] = contact(mail.contacts?.[account] ?? [], request.method, id, text && JSON.parse(text));
          json(body, status);
        });
        return undefined;
      }
      if (kind === "threads" && !id) return json({ threads: listOf(mail.reads, at.searchParams.get("list")), more: false });
      return json(kind === "threads" ? mail.reads[id] : mail.bodies?.[id]);
    }
    if (at.origin === FILES) {
      const { type, body, name } = files[at.pathname.split("/")[2]] ?? { type: "text/plain", body: "" };
      fetched.push({ path: at.pathname, referrer: request.headers.referer });
      return send(200, body, {
        "content-type": type, "content-disposition": `${INLINE.includes(type) ? "inline" : "attachment"}; filename="${name}"`,
      });
    }
    // There are no live updates here, and the app goes on without them.
    if (at.host === new URL(LIVE).host) return send(404, "");
    seen.push({ host: at.host, path: at.pathname + at.search, referrer: request.headers.referer, as: request.headers["sec-fetch-dest"] });
    const picture = web[at.host + at.pathname] ?? (/\.png$/.test(at.pathname) ? DOT : /\.svg$/.test(at.pathname) ? svg(at.host) : undefined);
    if (picture) return send(200, picture.body, { "content-type": picture.type });
    // A page that opens tries to take the app elsewhere.
    return send(200, "<!doctype html><title>Elsewhere</title><script>try{opener.top.location='https://taken.evil.example/'}catch{}</script>",
      { "content-type": "text/html", "access-control-allow-origin": "*" });
  };
  const server = https.createServer({ key: fs.readFileSync(`${work}/key`), cert: fs.readFileSync(`${work}/cert`) }, answer);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch({
    ...(channel && { channel }),
    // Nothing leaves this computer, so there is no proxy to go through.
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !/_proxy$/i.test(name))),
    args: [`--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`, "--no-proxy-server", `--log-net-log=${work}/net.json`],
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-NZ", timezoneId: "Pacific/Auckland", ...options });
  await context.addInitScript(() => {
    if (location.origin === "https://app.example.com" && self === top) localStorage["jmail.login"] ??= "r";
  });
  return {
    seen, fetched, linked, context,
    /** Closes all, and gives the browser's own record of what its network did. */
    stop: async () => {
      await browser.close();
      server.close();
      const log = fs.readFileSync(`${work}/net.json`, "utf8");
      fs.rmSync(work, { recursive: true });
      return log;
    },
  };
}

module.exports = { start, account, listed, message, APP, DOT };
