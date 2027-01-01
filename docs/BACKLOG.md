# Backlog

Things we may do later, and have decided not to do now.

## Use the same CDN as core

**Not now** (the owner, 2026-12-30). The app and core's API would share one CloudFront distribution, and so one address.

- **For:** no CORS, and no extra check before calls.
- **Against:** the two repos would depend on each other's deploys. Mail would be decrypted for a moment at an AWS edge
  that may be outside Australia.
- **Look at it again if** the extra check makes the app miss its speed targets.

## Check how long an email takes to show

**Wanted, and not in a step yet** (the owner, 2026-12-31). The time from an email arriving at jmail until it shows in a web
page that is already open, with nobody touching the page.

- **How:** a test after a deploy opens the inbox, sends a made-up email to an address of its own, and waits for it to show.
  It starts the clock when Amazon SES receives the email, as the time before that isn't ours.
- **It still waits after [Web 6](PLAN.md#the-steps)** (the owner, 2026-12-31). The browser test there reaches only the site and
  core, with no login for AWS, so it has no way to send an email. It needs something that sends one, and an address that comes
  to the browser test's account.
- **Set the limit from what is measured,** so that a slow creep is noticed.
- **Seen on 2026-12-31, from the logs of one email:** about 5 seconds from when `ses-mail` first handled it until core had
  it. The page then waited up to 30 seconds more, until its next check.
- **With live updates, on 2026-12-31:** 22 seconds from pressing send in Gmail, against 41 with the check. By the logs, about
  6 of those were from when `ses-mail` first handled it until core had stored all of it, with most functions starting cold. Most
  of the rest was before that, in Gmail and in AWS taking the email in.

## Always show pictures from this sender

**Not now** (the owner, 2026-12-31). A choice beside "Show pictures", so that the user isn't asked again for a sender they
trust.

- **It waits for core,** which has nowhere to keep the choice. Kept only on the device, it would be lost at logout.
- **Proposed: only for email that core has verified,** as anybody can write an address.

## Previews of attached photos

**Not now.** Small pictures of attached photos, in place of rows with only their names.

- **It waits for step 10.7 in [core's
  plan](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md),** which makes small copies.
  Without them, a page would fetch each whole photo.

## A status beside the labels

**Dropped** (the owner, 2027-01-01). Core says [what a notification is about and how that
stood](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/ORGANISING.md#who-sent-it-and-what-its-about),
such as a build that failed. The app was to show that on cards and in an open thread, in colour and with a link.

- **A rule can put a label on instead,** so a special mark is more than this needs. The app shows labels already, and a label also
  has a list and a count.
- **What labels don't do:** they have no colours. They are on a whole thread, and stay until a rule or the user takes them off. A
  rule can't make one from words that nobody knew before, such as "Due Friday".
- **Look at it again if** more services than GitHub say how something stands, and labels turn out not to be enough.

## Record what goes wrong in real browsers

**Wanted before other people use the app, and not in a step yet** (the owner, 2026-12-31). Amazon CloudWatch RUM (real user
monitoring) records errors, failed requests and load times in the browsers of the people who use a site.

- **For:** it shows faults and slowness that happen only on someone's own device, which the browser test can't see.
- **It must never record** subjects, addresses or anything else from mail. That includes the addresses of pages and requests.
- **It probably needs a change in rdk,** which has nothing for it now.
- **Check first:** its price, and what it stores, where and for how long.

## A signature

**Wanted, and not in a step yet** (the owner, 2027-01-02). The app adds it while you write, so that you see it and can change
it. A rule doesn't add it when the message goes.

- **It waits for [writing](PLAN.md#step-8-write-and-send),** and for a place in core to keep [each app's
  settings](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md#settings-for-each-app)
  (core 10.9).
