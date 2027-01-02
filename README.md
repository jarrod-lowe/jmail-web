# jmail-web

The user interface for jmail, a personal messaging service. It talks only to the `/v1` API of
[jmail-core](https://github.com/jarrod-lowe/jmail-core), which holds the mail and does the work.

## Status (2027-01-02)

**The app can log in and out, show the newest mail, open a thread to read it, and mark it seen or unseen,** which are
steps Web 2 to 4, and 8, of [the plan](docs/PLAN.md). It also shows an email's pictures and attachments (Web 5),
follows changes live (Web 7), moves threads (Web 9), with a swipe too, shows counts and older mail, has labels
and flags, and changes many threads at once. All of these work in `test`, on the owner's devices. Since then it has
got the page of your rules, Sweep in batches, [search](docs/PLAN.md#web-22-search), and
[putting a thread off until a day](docs/PLAN.md#web-17-put-a-thread-off-until-a-day). [The page of your
contacts, and blocking from an email](docs/PLAN.md#web-23-contacts-and-blocking) are built, and so are [keyboard
shortcuts](docs/PLAN.md#web-16-keyboard-shortcuts). They aren't tried in `test` yet. The app's code is in
[typescript/web/](typescript/web/), and
[rdk](https://github.com/jarrod-lowe/rdk) builds and publishes it.

- **Proposed:** [one installable web app for every system](docs/PLATFORMS.md).
- **Being built:** [a first, simple app](docs/PLAN.md) that reads email. Its plan is agreed (the owner, 2026-12-31).
- **Done:** [a browser test after each deployment](docs/ARCHITECTURE.md#the-browser-test-after-a-deploy), which is Web 6.
- **Agreed:** [what comes next](docs/PLAN.md#what-comes-next), and that prod waits until near the end, probably after sending
  works (the owner, 2026-12-31).
- **Being tried:** a [clickable mock-up](mockups/three-stages/index.html) of the inbox, with invented mail. Open the file in a
  browser. It isn't code to build on.
- **Agreed:** the [architecture](docs/ARCHITECTURE.md): static files, served by CloudFront, that call core directly.
- **Decided:** React, and [oauth4webapi](docs/ARCHITECTURE.md#login) for the login (the owner, 2026-12-31).
- **Not decided:** the look beyond the first version, and the domain names.
- **Later:** the [device test](docs/DEVICE-TEST.md), which is planned but not built.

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
3. [docs/PLAN.md](docs/PLAN.md): the first version, its steps, and what comes next.
4. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how it is built, delivered and connected to core.
   [docs/BACKLOG.md](docs/BACKLOG.md) has what is put off.
5. [docs/DEVICE-TEST.md](docs/DEVICE-TEST.md): the plan for trying the harder parts on real devices.
6. [docs/UI-NOTES.md](docs/UI-NOTES.md): ideas for this UI. Core supports any client, and designs none.
7. [docs/RDK-REQUIREMENTS.md](docs/RDK-REQUIREMENTS.md): what it needs from rdk, which makes its infrastructure.
8. jmail-core's [concept](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/CONCEPT.md)
   and [client protocol](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md).
