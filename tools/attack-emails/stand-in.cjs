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
const BUILT = path.join(__dirname, "../../.rdk/typescript/web");
const SETTINGS = {
  api: API,
  login: { issuer: "https://issuer.example.com/pool", pages: PAGES, clientId: "madeup", scopes: ["openid"] },
  live: { url: `${LIVE}/event/realtime`, host: "events.example.com" },
};
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
// As the CDN sends them.
const HEADERS = {
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
};

const listed = (id, subject, more = {}) => ({
  id, rev: "R", subject, preview: "", unread: false, lastAt: "2026-12-30T00:15:00Z", count: 1, types: [], place: "inbox",
  people: [{ kind: "email", value: "someone@example.com", name: "Someone" }], ...more,
});
const message = (id, body, more = {}) => ({
  id, type: "email", direction: "in", sortAt: "2026-12-30T00:15:00Z", title: "", read: true, senderVerified: "yes",
  participants: [
    { role: "from", kind: "email", value: "someone@example.com", name: "Someone" },
    { role: "to", kind: "email", value: "sam@example.com" },
  ],
  participantCount: 2, deliveredTo: ["sam@example.com"], suspect: false, truncated: false, lossy: false,
  files: [], fileCount: 0, content: { version: "1", ...(body && { body }) }, ...more,
});

const places = ["inbox", "now", "archive", "trash", "spam"].map((id) => ({ id, canMoveTo: true }));
const account = (threads = [], more = false) => ({
  id: "home", name: "Home", language: "en", totals: { inbox: { total: threads.length, unread: 0 } }, inbox: { threads, more },
  liveChannel: "/madeup-live/changes/home",
});

/** `mail` has `accounts`, `reads` (threads by ID) and `bodies` (by message ID). `change` may alter a file of the app's. */
async function start({ mail, change = (_name, text) => text, browser: options = {} }) {
  const seen = [];
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "attack-emails-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=example.com",
    "-keyout", `${work}/key`, "-out", `${work}/cert`], { stdio: "ignore" });

  const answer = (request, response) => {
    const at = new URL(request.url, `https://${request.headers.host}`);
    const send = (status, body, headers = {}) => response.writeHead(status, headers).end(body);
    const json = (body) =>
      send(body ? 200 : 404, JSON.stringify(body ?? {}), {
        "content-type": "application/json", "access-control-allow-origin": APP, "access-control-allow-headers": "authorization",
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
      if (!account) return json({ accounts: mail.accounts, places });
      return json(kind === "threads" ? mail.reads[id] : mail.bodies?.[id]);
    }
    // There are no live updates here, and the app goes on without them.
    if (at.host === new URL(LIVE).host) return send(404, "");
    seen.push({ host: at.host, path: at.pathname + at.search, referrer: request.headers.referer });
    // A page that opens tries to take the app elsewhere.
    return send(200, "<!doctype html><title>Elsewhere</title><script>try{opener.top.location='https://taken.evil.example/'}catch{}</script>",
      { "content-type": "text/html", "access-control-allow-origin": "*" });
  };
  const server = https.createServer({ key: fs.readFileSync(`${work}/key`), cert: fs.readFileSync(`${work}/cert`) }, answer);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch({
    // Nothing leaves this computer, so there is no proxy to go through.
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !/_proxy$/i.test(name))),
    args: [`--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`, "--no-proxy-server", `--log-net-log=${work}/net.json`],
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-NZ", timezoneId: "Pacific/Auckland", ...options });
  await context.addInitScript(() => {
    if (location.origin === "https://app.example.com" && self === top) localStorage["jmail.login"] ??= "r";
  });
  return {
    seen, context,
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

module.exports = { start, account, listed, message, APP };
