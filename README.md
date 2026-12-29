# jmail-web

The user interface for jmail, a personal messaging service. It talks only to the `/v1` API of
[jmail-core](https://github.com/jarrod-lowe/jmail-core), which holds the mail and does the work.

## Status (2026-12-30)

**Design stage: nothing is deployed.** The repo is set up for [rdk](https://github.com/jarrod-lowe/rdk), with an empty
`test` environment. This is version 0.2 of jmail, and it waits for
[core's 0.1](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md).

- **Proposed:** [one installable web app for every system](docs/PLATFORMS.md).
- **Being tried:** a [clickable mock-up](mockups/three-stages/index.html) of the inbox, with invented mail. Open the file in a
  browser. It isn't code to build on.
- **Agreed:** the [architecture](docs/ARCHITECTURE.md): static files, served by CloudFront, that call core directly.
- **Not decided:** the toolkit, the look, and the domain names.
- **Next:** other design work, then the [device test](docs/DEVICE-TEST.md), which is planned but not built.

## What belongs where

| Here | In jmail-core |
| --- | --- |
| Toolkit, layouts, look, accessibility | The `/v1` API and its OpenAPI document |
| What the app keeps on the device, and wiping it at logout | What sync promises, and how live updates are sent |
| Drawing an email safely: the sandboxed frame, loading remote images on request | Storing the cleaned HTML, which `jmail-email` makes |
| Install, notification and offline behaviour on each device | Deciding when to send a notification |
| The browser's side of logging in | The Cognito user pool, its settings and access checks |

If the UI needs something the API doesn't offer, change the API's design in jmail-core first.

## Reading order

1. [CLAUDE.md](CLAUDE.md): the working rules. They apply to people too.
2. [docs/PLATFORMS.md](docs/PLATFORMS.md): which systems it runs on, how, and what that costs.
3. [docs/DEVICE-TEST.md](docs/DEVICE-TEST.md): the plan for trying it on real devices first.
4. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how it is built, delivered and connected to core.
   [docs/BACKLOG.md](docs/BACKLOG.md) has what is put off.
5. [docs/UI-NOTES.md](docs/UI-NOTES.md): ideas for this UI. Core supports any client, and designs none.
6. [docs/RDK-REQUIREMENTS.md](docs/RDK-REQUIREMENTS.md): what it needs from rdk, which makes its infrastructure.
7. jmail-core's [concept](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/CONCEPT.md)
   and [client protocol](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md).
