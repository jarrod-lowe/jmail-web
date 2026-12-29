# What rdk needs to provide for the web app

The kinds and abilities that [rdk](https://github.com/jarrod-lowe/rdk) has to have before jmail's web app can be built
as [designed](ARCHITECTURE.md), in the order they are needed. Written 2026-12-30, against rdk's `main` at commit
`4e7e689`. It replaces the first draft, and is numbered afresh.

**This says what, and not how.** How definitions look, which AWS features to use, and whether two items become one are
rdk's to decide. [Notes](#notes-for-whoever-builds-it) at the end hold what we learned about AWS on the way, to save
time. They aren't requirements.

**Something that can be added to several kinds is a kind of its own, and each kind that can use it is a separate item**
(the owner, 2026-12-30). A domain name is one.

[Core's list](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/RDK-REQUIREMENTS.md) is R1 to R32, and its
[five rules for everything](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/RDK-REQUIREMENTS.md#true-of-everything)
hold here too. This list is W1 onwards. **Before** is the work that can't start without the item. Some is in
`jmail-core`, by its number in [core's
plan](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md#goals-10-to-13-ready-for-a-client).

## Building and publishing the app

For `jmail-web`. Three kinds, joined by their definitions: `typescript` publishes to a bucket, and a CDN serves that
bucket. The bucket is the `s3-bucket` that rdk has already.

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W1 | **Kind: `typescript`** (the owner, 2026-12-30). Compiles a project's TypeScript to JavaScript, with its pages, styles and pictures. Uses exactly the package versions in the lock file. It runs once, and every environment gets the same result. It brings the standard code checks, as Go has: format, lint, types, tests and known vulnerabilities, and the same on a laptop | A package that isn't in the lock file stops it, and so does a bad example for each check. Test and prod get the same JavaScript | The first code |
| W18 | **`typescript`: package code never sees a token** (the owner, 2026-12-30). npm packages often turn out to hold trojans, so **every step that runs their code has no token of any kind within reach:** not for AWS, GitHub or npm, no secret, and no way to ask for one. That covers installing, compiling, the code checks and the tests, on a branch and on `main`. Those steps have no internet either, once the packages are downloaded, and downloading runs none of their code. **The deploy, which does have tokens, never runs package code.** It only copies the files that were made. Nothing else passes between them, such as a cache. The same holds on a laptop | A package made to look for tokens, in its install script and while compiling, finds none and can't send anything out. On a laptop, it can't read the owner's AWS login | The first code |
| W2 | **`typescript`: publish to a bucket.** The definition names the `s3-bucket`. A new version appears whole, and never half of each. The files of older versions stay for a number of days that the definition sets. Files that keep their name are marked so that nobody is served a stale one. An earlier version can be put back | A page opened before a deploy can still load the rest of its own version | The first deploy |
| W3 | **`typescript`: client data from a URL** (the owner, 2026-12-30). The definition has a URL for each environment. The deploy fetches it, and publishes the answer as a file beside the JavaScript. Values from it can also fill marked places in the start page. **The answer is checked first:** it is JSON, and its addresses use `https` or `wss` and are on hosts that the definition allows. If anything fails, the deploy stops and the live files stay as they were. The log shows what changed | Test and prod have different data beside the same JavaScript. An address on another host stops the deploy | The first deploy |
| W4 | **Kind: CDN.** Serves an `s3-bucket` over HTTPS, and the bucket can't be read directly. A path that isn't a file can be answered with the start page, but a missing file is an error. No deploy replaces or removes it by mistake. No cost when idle, and a flood of visitors can't run up a large bill | A made-up path gives the start page, a missing script gives 404, and the bucket refuses a direct request. A new version is served within a minute | The first deploy |
| W5 | **CDN: safe headers.** Always there, with nothing to set: browsers use HTTPS only, and no other site can show this one inside itself | Another site's frame stays empty | The first deploy |
| W6 | **Tests after a deploy: in a browser.** Part of R5. Tests can open the site that was just deployed, in a real browser. A failure in test holds back prod. If they use npm packages, W18 holds, and the test login is all they have | A page that loads but shows nothing stops prod | The first deploy |

**W18 protects the pipeline, and not the app.** A trojan can also hide in the JavaScript that is made, and then runs
where the login and the mail are. Nothing in a build can rule that out. What lowers the risk:

- **`typescript` refuses a package version that is less than 7 days old,** unless the project allows that one by name, as
  for an urgent fix. Most trojans are found within days. (Proposed.)
- **The app uses few packages,** and a new one shows in the review with all that it brings.
- **The page's limits** on what it may connect to make it harder to send anything out, but not impossible.

**Why the start page needs filling in (W3):** it holds the limits on what the page may load and connect to, and those
are the addresses in the client data. The browser needs them before any JavaScript runs.

## A domain name

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W7 | **Kind: domain name.** One name under a domain that the owner has, different in each environment, with a certificate that renews by itself. The domain can be looked after outside rdk, and be shared by several projects. **A project can touch only its own names,** and none of the domain's other records, such as those for email. The name goes when what it points to goes | Test can't change prod's name, another project's, or an email record | W8 to W10 |
| W8 | **CDN: use a domain name** | The site answers on it, and the next plan shows no change | Anyone installs the app |
| W9 | **User pool: use a domain name,** for the login pages. A pool in use can be given one, but its passkeys stop working | Someone adds a passkey and logs in there | Core 10.1. Better before core 2.1, where the first passkeys are made |
| W10 | **HTTP API: use a domain name** | A signed call and one with a login token both work on it | Core 10.8 |

## An API that web pages can call

For `jmail-core`.

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W11 | **HTTP API: a route that is open on purpose.** One named route needs no login, and has a limit on requests of its own. It is easy to see in a review, and **every other route stays closed** | The route answers anyone. A flood of calls to it doesn't slow the others. No other route can be opened by the same permission | Core 10.8 |
| W12 | **HTTP API: calls from web pages.** Pages on the addresses we name can call it, different ones in each environment, and pages elsewhere can't. Browsers are told how long to remember that | A page on a named address gets an answer, and one elsewhere doesn't | Core 10.8 |
| W13 | **`lambda`: its own project's user pool.** A function can be given the pool's addresses and the ID of each client, as it can for another project's | A function gives the right client ID in each environment | Core 10.8 |
| W14 | **`s3-bucket`: use from web pages.** Pages on the addresses we name can upload and read files with a link, and pages elsewhere can't | A page uploads a file and reads it back | Keeping opened files for offline use, and core 12.3 |

These come after R11, which checks login tokens and isn't built yet.

## Live updates

For `jmail-core`.

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W15 | **Kind: live updates.** Tells open pages at once that something happened. Only the functions named can send. **Who may listen to what is decided by a check that the project writes,** which can read only the table rows it is given. Nobody can listen to everything. It takes the same login tokens as the API. A function can be given its address. No cost when idle | A message reaches the right listener within seconds. Another person's login is refused, and a listener can't send | Core 10.3 |

## Notifications

For `jmail-core`.

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W16 | **Kind: secret.** One value for each environment, set by the owner and left alone by deploys. It is never in the repo, Terraform's state, a plan or a log. Only the functions named can read it, and the pipeline can't. **When it is replaced, the old and the new can both be read for a while** | A named function reads it, and another function and the deploy roles are refused. It is unchanged after two deploys | Core 13.1 |

## Before anyone relies on it

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W17 | **Alarm and dashboard: CDN.** R15 and R26 cover it, and show when it can't be reached or gives errors | A failure made on purpose sends an email | Others use it |

## Later

Worth not ruling out: one CDN for a bucket and an API, even one from another repo
([backlog](BACKLOG.md)); a domain name for live updates; and giving a new version to a few people first.

## Not needed

- Published addresses, for the web app. It [asks core](ARCHITECTURE.md#finding-core) instead.
- A command of the project's own in the deploy. W3 does what it was for.
- Pages made on a server, or counts of visitors.
- `kind: terraform`.
- Deploying a pull request to test before it merges.

## Notes for whoever builds it

What we found in AWS's documentation, rdk's code and the Terraform provider. None of it has been tried. Use it or not.

| | Found |
| --- | --- |
| W2 | `aws s3 sync --delete` removes files that an open page still needs. Upload the files with a name of their own first, and the start page last. `sync` compares size and time, not content. Emptying the cache is free for 1,000 paths a month, and `/*` counts as one |
| W18 | From memory, and not checked: a GitHub job always has a token of its own, and the checkout step leaves one in the repo's folder. Trojans have read tokens from the memory of GitHub's runner, so a separate job with no permissions, and a container for the package code, are both worth having. `npm ci --ignore-scripts` installs without running anything. npm and pnpm can refuse versions that are too new |
| W4 | CloudFront has a Free plan: 1 million requests and 100 GB a month, and no charge for going over, though it may slow down. **An account can have 3,** and each environment needs one. It has no logs, takes only AWS's own cache and header policies, and must have a WAF web ACL. Terraform can set it with `aws_pricingplanmanager_subscription`, from provider 6.69.0. Pay-as-you-go includes 1 TB and 10 million requests a month, without those limits, but a flood is charged for |
| W4 | A CloudFront Function can turn a path that isn't a file into the start page. Custom error pages do it too, but would also hide a missing file. Storage that CloudFront may read but not list answers 403 for one, not 404 |
| W5 | AWS's managed `SecurityHeadersPolicy` does both |
| W6 | rdk's tests after a deploy will be Go tests, and browser tests are usually TypeScript |
| W7 | CloudFront and Cognito want the certificate in `us-east-1`, wherever the rest is. We expect an HTTP API to want it in its own Region (not checked) |
| W8 | One Free plan covers one domain |
| W9 | Cognito wants the parent of the login name to have an address (an A record). A passkey belongs to the whole login name |
| W10, W12 | An HTTP API still answers on the address AWS gave it. It checks tokens itself, so that is safe |
| W11 | Today an approved permission for one open route opens any route of the project's APIs, by rdk's own notes, as AWS can't limit it to one. rdk also measured that its limit on requests counts the whole API |
| W14 | S3 needs CORS rules, naming the exact address. Showing a picture or downloading by link needs none |
| W15 | AppSync Events can do this, in Sydney. Terraform has the API and its namespaces. A connection lasts 24 hours at most. We couldn't find out whether it closes when a login ends, so test that |
| W16 | SSM or Secrets Manager. If Terraform makes the value, it is in the state |
| W17 | CloudFront's measurements are kept in `us-east-1` |
