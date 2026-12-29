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

The app has to know where core is in its environment. **Proposed:**

1. **Core publishes its addresses,** as [it already plans to](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md#goal-2-log-in-and-call-the-api):
   the API, the login pages, the app's client ID and, later, live updates. None is secret.
2. **The deploy of this repo reads them,** and writes them to a small settings file beside the app's files. The build
   knows none of them, so the same build goes to test and then prod.
3. **The app reads that file when it starts.** The service worker keeps a copy, so it costs nothing after the first
   time, and works offline.

- **The page's limits on what it may connect to need the same addresses,** so the deploy sets both from one list.
- **If core moves, this repo has to be deployed again.** Giving core's API a name under our own domain would make that
  rare.
- **If core isn't there yet,** the file has gaps, and the app says that it isn't set up.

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

Proposed. It happens in the browser, on Cognito's own pages, with a code and PKCE.

- **The app keeps a refresh token on the device.** A script that got in could steal it, so the limits on what the page
  may load matter a lot. Avoiding this would take a server.
- **A refresh token works once.** Two open tabs must take turns to renew.
