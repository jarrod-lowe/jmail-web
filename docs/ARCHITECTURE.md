# Architecture

How the web app is built, delivered and connected to `jmail-core`. Started 2026-12-30. **Being worked out:** what the
owner has decided says so, and the rest is proposed.

## The shape

**This repo makes static files, and has no server of its own** (the owner, 2026-12-30). TypeScript is built into
JavaScript, stored in S3, and served by CloudFront on [our own domain name](PLATFORMS.md#decisions-for-the-owner).
There are no functions, tables or queues here.

```mermaid
flowchart LR
  S3[(S3: the app's files)] --> CF[CloudFront, our domain] --> App[The app, in the browser]
  App -->|log in| Cognito
  App -->|everything else| API[core's API]
  Live[core's live updates] -->|these threads changed| App
  App <-->|links from core| Files[(core's S3)]
  Push[core's notifications] -->|through Apple, Google or Mozilla| App
```

Everything the app talks to belongs to core, apart from its own files.

## Calling core

**The app calls core's API directly, and not through its own CloudFront** (the owner, 2026-12-30). So the two repos
stay separate, and mail goes straight to Sydney.

- **Core must allow the app's address** (CORS), as the two are on different ones.
- **The browser makes an extra check before many calls.** It can remember the answer for a while. Measure what this adds
  to the 1-second startup, and to opening a thread.
- Sharing a CDN with core instead is in the [backlog](BACKLOG.md).

## Finding core

**Core tells the app how to connect** (the owner, 2026-12-30). This repo holds one address for each environment: that of
[`GET /v1/clients/web`](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md#how-a-client-connects)
on core's API, which needs no login. `web` is this client's name there. Any other client has its own.

1. **The deploy calls it,** and gets the API's address, the login pages, the client ID, where file links point and, later,
   live updates.
2. **It checks the answer.** Everything must use `https` or `wss`, and be on an address that this repo expects. A wrong
   one could send people to a false login page. The log shows what changed.
3. **It writes a settings file, and the page's limits on what it may connect to,** and puts both in S3 with the
   JavaScript. The build knows none of this, so the same build goes to test and then prod.
4. **The app reads the file when it starts.** The service worker keeps a copy, so it is quick and works offline.

- **Core and this app can be in different AWS accounts,** as nothing but a web address joins them.
- **Core is deployed first.** If the call or the check fails, the deploy stops and the live site stays as it was.
- **A change in core needs a deploy here.** Core keeps old addresses working until then.
- **Why the app doesn't make this call itself:** it would be one more at every start, and the page's limits have to be
  known before the page loads.

## Inside the app

Proposed.

| Part | What it does |
| --- | --- |
| **Screens** | Draw only from what is stored on the device, so they are quick and work offline |
| **Local store** | Recent mail, in the browser's own database (IndexedDB). Wiped at logout |
| **Sync** | Fetches what changed. The user's own changes show at once, and wait in a queue to be sent |
| **Service worker** | Opens the app offline, and shows notifications |
| **Email frame** | A sealed frame for each email, where no script can run |

- **The types for each call are generated from core's OpenAPI document,** so a mismatch fails the build.
- **React,** unless the [device test](DEVICE-TEST.md) rules it out.

## Login

**It happens in the browser, and the app keeps it on the device** (the owner, 2026-12-30). People log in on Cognito's
own pages, and the app gets its tokens with a code and PKCE. The alternative, a small server that holds the login, would
end the rule that this repo has none.

- **The refresh token is kept in the browser's storage,** and lasts 30 days from the login. The access token lasts 15
  minutes, and is kept only in memory.
- **A script that got in could steal the login.** So the limits on what the page may load and connect to are the main
  defence, with the sealed email frame. No code is loaded from other sites.
- **A refresh token works once.** Two open tabs must take turns to renew.
- **The app logs out of Cognito's own page as soon as it has its tokens,** or the next person at that browser could add
  a passkey of theirs.
- **Logging out** ends the login at Cognito, and wipes the tokens and the mail from the device.
