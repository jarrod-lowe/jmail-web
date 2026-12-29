# What the web app needs from rdk

What [rdk](https://github.com/jarrod-lowe/rdk) has to make possible for jmail's web app, in the order it is needed.
Written 2026-12-30, against rdk's `main` at commit `a1d334c`. **Proposed: the owner hasn't agreed it yet.**

**This says what, and not how.** Which AWS features to use, how definitions look, and whether two items become one kind
are rdk's to decide. [Notes](#notes-for-whoever-builds-it) at the end hold what we learned about AWS on the way, to save
time. They aren't requirements.

[Core's list](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/RDK-REQUIREMENTS.md) is numbered R1 to R31.
This one starts at W1, so the two can't be confused. **Before** is the work that can't start without it. The web app has
no plan of pull requests yet, so for `jmail-web` that is a step. For `jmail-core` it is a pull request in [its
plan](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md#goals-10-to-13-ready-for-a-client).

**Some of these are for `jmail-core`,** as it owns the login, the live updates and the notifications. They are here
because only a client needs them. Sending email (core's goal 12) isn't covered, except for uploads.

## True of everything

[Core's five rules](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/RDK-REQUIREMENTS.md#true-of-everything)
hold here too, and one more:

- **Whatever the site serves is public.** The app's files are in a public repo and need no login. So nothing private can
  be put among them, by a build or a deploy.

## Needed from core's list

The web app also relies on these. It adds nothing to them.

| | For | In rdk |
| --- | --- | --- |
| R2 | Deploy roles that can't read data | Yes |
| R9 | The login pages, with a web app as one of the clients | Yes |
| R11 | An API that checks login tokens | No |
| R12 | Finding core's addresses | Yes, for an API, a queue and a user pool |
| R5 | Tests after a deploy | Being built, as Go tests |
| R15, R26 | Alarm and dashboard | No |

## Step 1: a page at its own address

| | What jmail needs | Done when | Before |
| --- | --- | --- | --- |
| W1 | **Standard code checks for TypeScript.** As R1 does for Go: badly formatted, wrongly typed, failing or vulnerable code can't be deployed, and the same checks run on a laptop | A bad example of each kind is stopped | First pull request with code |
| W2 | **A build that can be trusted.** Only the exact package versions in the lock file are used. **The build has no access to AWS,** as other people's code runs in it. What was tested in test is what goes to prod, and is not built again | A package that isn't in the lock file stops the build. Test and prod serve the same files | First deploy |
| W3 | **Web site.** Serves the built files over HTTPS, and only through the site, never from the storage behind it. Any address inside the app opens the app. A file that doesn't exist gives an error, and not the app. No cost when idle, and **a flood of visitors can't run up a large bill** | A link to a thread opens the app. A missing script gives a 404. The storage refuses a direct request | First deploy |
| W4 | **An address that stays.** No deploy changes the site's address or removes the site by mistake. Installed apps and notifications belong to that address, and would be lost with it | A definition that would replace the site is stopped | First deploy |
| W5 | **Deploys that don't break an open app.** Someone with the app open can go on using it, including parts they hadn't opened yet. The files of older versions stay for at least 30 days. A new version is there for everyone within a minute, whole and never half of each. The last version can be put back | An app opened before a deploy opens a new screen after it. A new visit gets the new version | First deploy |
| W6 | **Limits on what the page can do.** We say which addresses the page may load from and connect to, and the browser enforces it. The list can hold addresses that differ by environment. No other site can show the app inside itself, and browsers use HTTPS only | A script from elsewhere doesn't run, and another site's frame stays empty | First deploy |
| W7 | **Tests in a real browser after a deploy,** as part of R5. They open the site that was just deployed. A failure in test holds back prod | A page that loads but shows nothing stops prod's deploy | First deploy |

**W6 matters most for safety.** The app shows email from strangers, and a script that got in could read all the mail.

## Step 2: log in and show mail

| | What jmail needs | Done when | Before |
| --- | --- | --- | --- |
| W8 | **Another repo's API under the site's address.** What is asked for under `/v1/` goes to core's API, found by its published address. The login token goes with it. **Answers are never kept on the way,** and arrive unchanged, errors too. Test's site only ever reaches test's API | A call with a token works, and one without gets core's own error. The same call by two people gives each their own answer | Step 2 |
| W9 | **Addresses for the app.** The app can find out, when it starts, its environment's published addresses and IDs: the login pages, its client ID and live updates. One build works in every environment (W2) | The same files log in to test's pool on test, and prod's on prod | Step 2 |
| W10 | **The login knows the app's address.** `jmail-web` publishes its site's address, and core's user pool accepts it as a place to send people after logging in and out. **Either side can be deployed first,** and a later change logs nobody out | Both are deployed from nothing, in either order, and login works once each has been deployed again | Core 10.1 |
| W11 | **`s3-bucket`: use from the app's page.** A browser on the app's address, and no other site's, can upload a file and read one, with a link that core gave out | The app uploads and reads a file, and a page on another address can't | Core 12.3, or the first time the app keeps a file for offline use |

The app needs core's addresses (W8 and W9) and core needs the app's (W10), so neither repo may wait for the other. [Our own domain
name](#before-anyone-relies-on-it) would make W10 simple, as both addresses would be known beforehand.

For the tests to log in, they need [core's test login](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/RDK-REQUIREMENTS.md#the-test-login).

## Step 3: keep in step with other devices

| | What jmail needs | Done when | Before |
| --- | --- | --- | --- |
| W12 | **Live updates.** An open app is told at once when something changed. Only the functions we name can send. **Who may listen to what is decided by a check of ours,** made when they start listening, which can read only the rows we name. Nobody can listen to everything. No cost when idle, and its address can be published | A change on one device shows on another within seconds. Someone else's login is refused, and a listener can't send | Core 10.3 |

## Step 4: notifications on a phone

| | What jmail needs | Done when | Before |
| --- | --- | --- | --- |
| W13 | **A secret.** Each environment has its own value, set by the owner. It is never in the repo, in Terraform's state, in a plan or in a log. Only the function we name can read it, and the pipeline can't. Deploys leave it alone. **It can be replaced, with the old and the new both in use for a while** | The function reads it, another function and the deploy roles are refused, and it is unchanged after two deploys | Core 13.1 |

It holds the key that signs notifications.

## Before anyone relies on it

| | What jmail needs | Done when | Before |
| --- | --- | --- | --- |
| W14 | **Our own domain name,** for the site and for the login pages, different in each environment. Certificates renew by themselves. The domain may be looked after somewhere else | Both answer on our names, and the next plan shows no change | Anyone adds a passkey or installs the app, if [we use one](#decisions-for-the-owner) |
| W15 | **The site in the alarm and the dashboard** (R15 and R26). They show when it can't be reached, or when calls to `/v1/` fail through it but not directly | A failure made on purpose sends an email | Others use it |

**W14 can't be put off for long.** A passkey works only at the login address it was made for, and installed apps and
notifications only at the app's. Changing either later makes everyone start again.

## Later

Worth not ruling out: a copy of the app in a [native wrapper](PLATFORMS.md#what-wrappers-would-cost), which calls the API
from an address of its own; and giving a new version to a few people first.

## Not needed

- Pages made on a server. The site only serves files.
- Counting or logging visitors.
- Email attachments through the site. They come straight from core's storage.
- `kind: terraform`, as in core.
- Deploying a pull request to test before it merges. The app can run on a laptop, with invented mail.

## Decisions for the owner

| | Suggestion |
| --- | --- |
| 1. Our own domain name, or the ones AWS gives | **Our own,** settled before the first passkey. It costs a yearly fee for the name, if we don't use one we have. AWS's names are free, but we could never move off them without everyone starting again |
| 2. Mail passing through AWS's edge outside Australia | **Accept it.** With W8, an answer is decrypted for a moment at the AWS edge that serves the user, and CloudFront is told to keep no copy. AWS can't limit that to Australia, and someone travelling will probably use one abroad. The alternative is for the app to call core in Sydney directly |

## Notes for whoever builds it

What we found in AWS's documentation, rdk's code and the Terraform provider. None of it has been tried. Use it or not.

| | Found |
| --- | --- |
| W2, W5 | `aws s3 sync --delete` removes files that an open app still needs. Upload the hashed files first and `index.html` last. `sync` compares size and time, not content |
| W3 | CloudFront has a Free plan with a fixed price of nothing: 1 million requests and 100 GB a month, with no charge for going over, though it may slow down. **An account can have 3,** and test and prod need one each. It has no logs, takes only AWS's own cache and header policies, and must have a WAF web ACL. Terraform can set it with `aws_pricingplanmanager_subscription`, from provider 6.69.0. Pay-as-you-go includes 1 TB and 10 million requests a month, with no such limits, but a flood is charged for |
| W3, W8 | CloudFront's custom error pages apply to the whole site, so they would turn core's 403 and 404 into the app's page. A CloudFront Function on the app's files only can send addresses inside the app to `index.html` |
| W3 | Storage that CloudFront may read but not list answers 403 for a missing file, not 404 |
| W4 | The `cloudfront.net` name belongs to the distribution, so a replaced one should get a new name (not confirmed) |
| W5 | `index.html`, the service worker and the manifest keep their names, so they need `no-cache`. Emptying the cache is free for 1,000 paths a month, and `/*` counts as one |
| W6 | AWS's `SecurityHeadersPolicy` stops framing and asks for HTTPS, but has no content security policy. Core's design puts that in the page, where it can't control framing. A CloudFront Function can send it instead, but doesn't run for errors. The live updates address starts with `wss://` and has to be listed by itself |
| W7 | rdk's tests after a deploy will be Go tests, and browser tests are usually TypeScript |
| W8 | CloudFront drops `Authorization` unless told otherwise. The managed policies `CachingDisabled` and `AllViewerExceptHostHeader` pass it on. Sending the site's own `Host` header gives a 403. The API can still be called directly, so it must check tokens itself |
| W10 | Cognito wants the exact address, and takes no patterns. Terraform can change it without replacing the client. In rdk today the addresses are written in the definition, and a site can't be published |
| W11 | S3 needs CORS rules for this, naming the exact address. Showing a picture or downloading by link needs none |
| W12 | AppSync Events can do this, in Sydney. Terraform has the API and its namespaces. A connection lasts 24 hours at most. We couldn't find out whether it closes when a login ends, so test that |
| W13 | SSM or Secrets Manager. If Terraform makes the value, it is in the state. rdk's settings for functions aren't for secrets |
| W14 | CloudFront and Cognito both want the certificate in `us-east-1`. Cognito also wants the parent of its name to have an address of its own |
| W15 | A CloudFront site's measurements are kept in `us-east-1` |
