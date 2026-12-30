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
- **It needs [Web 6](PLAN.md#the-steps) first,** for the browser and the test login. It also needs a way for the test to
  send email, and an address that comes to the browser test's account.
- **Set the limit from what is measured,** so that a slow creep is noticed.
- **Seen on 2026-12-31, from the logs of one email:** about 5 seconds from when `ses-mail` first handled it until core had
  it. The page then waited up to 30 seconds more, until its next check.
- **Measure it again** once live updates, which replace that check, are in `test`.
