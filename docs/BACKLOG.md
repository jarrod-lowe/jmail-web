# Backlog

Things we may do later, and have decided not to do now.

## Use the same CDN as core

**Not now** (the owner, 2026-12-30). The app and core's API would share one CloudFront distribution, and so one address.

- **For:** no CORS, and no extra check before calls.
- **Against:** the two repos would depend on each other's deploys. Mail would be decrypted for a moment at an AWS edge
  that may be outside Australia.
- **Look at it again if** the extra check makes the app miss its speed targets.
