# Plan: a first, simple app

How to get from nothing to reading a real email in the browser, as small pull requests. **Agreed with the owner on
2026-12-31.** It is for `test` only: prod comes after it.

It moved ahead of most of [core's
plan](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md) (the owner, 2026-12-31), so
that real mail can be tried in a UI early. The rest of the app has no plan yet.

## What the first version does

| It does | It doesn't yet |
| --- | --- |
| Log in, stay logged in, and log out | Change anything. **Opening an email doesn't mark it as read** |
| Show the inbox: the newest 50 threads | Older threads, search, labels or places |
| Open a thread, and show each email safely | Write or send |
| Show an email's pictures when asked, and open its attachments | Work offline, install, or notify |

- **The code is kept.** It is the start of the real app, in React. The [local store, sync and service
  worker](ARCHITECTURE.md#inside-the-app) go underneath it later.
- **It runs in an ordinary browser tab,** on a phone and a Mac.
- **It looks like the [mock-up](../mockups/three-stages/index.html)**: its colours, type and cards, as one plain list.
  There is no Sweep, Now or Waiting, as core has no such places yet.
- **Everything about the look is in [one theme file](ARCHITECTURE.md#the-look).**
- **It uses the addresses that AWS gives,** for the app, the API and the login pages. [Our own
  names](PLATFORMS.md#decisions-for-the-owner) come before anyone else gets a login.

## The steps

In order. 🔑 means that `bootstrap.sh` has to run before the merge. Whoever builds the step runs it, with the owner's yes
and AWS login (the owner, 2026-12-31).

| | Repo | What | Waits for | Done when |
| --- | --- | --- | --- | --- |
| Web 1 🔑 | web | Upgrades rdk, and puts an empty site at an address of its own: the bucket and the CDN | An rdk release with W1, W2, W4, W11 and W12 | A placeholder page opens over HTTPS, and the bucket refuses a direct request |
| Core 10.1 🔑 | core | Upgrades rdk, and adds a login client for the web app, which returns to that address | Web 1, and core 4.1's changes to `rdk/` | Cognito's login page opens for the web app, and returns to it |
| Core 10.8 | core | [`GET /v1/clients/web`](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md#how-a-client-connects), and calls allowed from the app's address | Core 10.1 | It answers with no login. Every other call still refuses, and a page elsewhere can't read an answer |
| Web 2 | web | The app, with its theme file: log in, stay logged in, log out | Core 10.8 | The owner logs in with a passkey on a phone and a Mac, and is still logged in the next day |
| Web 3 | web | The inbox | Web 2 | The owner's real inbox shows on both |
| Web 4 | web | Opens a thread, with each email in its [frame](ARCHITECTURE.md#showing-an-email) | Web 3, and core 4.1 | A set of attack emails does nothing in a real browser, and a real email reads well |
| Core 10.3 🔑 | core | [Live updates](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md#live-updates), through AppSync Events: tells an open page which threads changed | Web 4, and an rdk release with W15 | A change reaches a page that is open within seconds, and nobody else's |
| Web 7 | web | [Listens to them](ARCHITECTURE.md#live-updates), and **removes the check every 30 seconds**. Coming back to the page or reconnecting still fetches the inbox, as a message can be lost | Core 10.3 | A new email shows within seconds with nobody touching the page, and a page left open asks core for nothing by itself |
| Web 5 | web | "Show pictures", attached pictures, and opening attachments | Web 4 | Nothing remote loads before the button is pressed |
| Web 6 🔑 | core, web | The [browser test after a deploy](ARCHITECTURE.md#tests), with a test login and a made-up email of its own to open. One PR in each repo, core's first | Web 5, and an rdk release with W6 | A page that breaks on purpose fails the deployment |

**This plan is finished** when a browser test logs in and opens a made-up email after every deployment, and the owner has
read a real email with a passkey on a phone and a Mac.

**Next** is marking as read, once core has its step 5.1.

**Web 3 is done** (2026-12-31): the owner's real inbox showed on a phone and a Mac, and so did a new email. Web 2 is done
once the owner is still logged in the next day.

**Web 4 is built, and not yet proved** (2026-12-31). A [set of attack emails](../tools/attack-emails/README.md) did nothing
in Chromium. The owner tries real email on a phone and a Mac, which also tries Safari, once it is in `test`.

**Web 7 is built, and not yet proved** (2026-12-31). It was tried in Chromium with stand-ins for core and AppSync. **It must
not be merged before core 10.3 is in `test`,** as the deploy stops without the address for live updates in core's answer. That
address also has to be in `settings_allowed_addresses`, in `rdk/web.yaml`.

**Live updates moved up to straight after Web 4** (the owner, 2026-12-31). Web 7 has its number because it was added last.

## Worth knowing before building

- **The empty site comes first** because AWS gives a CDN its address only when it makes it. Core has to list that address,
  for the login's return and for the calls that it allows. rdk v0.5.14 takes both only as text, so core 10.1 writes the
  address into core's definitions. It stays the same until the CDN is deleted, which rdk's deletion protection prevents.
- **Core 10.8 comes before the app,** as the deploy here fetches core's answer and stops without it. So does the check of a
  pull request.
- **Until Web 6, each step is checked in a real browser with invented mail** by whoever builds it, and tried in `test` by
  the owner.
- **Email 4.8** (safe style sheets) isn't needed first, but without it many newsletters are too wide for a phone.
- **Cognito's token endpoint answers a page from another site** (tried on 2026-12-31), so the app can log in with no server.
- **Two test logins at once:** core's tests compare totals before and after, so the browser test needs a made-up account
  that core's own tests don't use.
- **The CDN is on CloudFront's Free plan.** AWS allows three in an account, for all its projects, and each environment takes
  one. Another project had one of them on 2026-12-31.
