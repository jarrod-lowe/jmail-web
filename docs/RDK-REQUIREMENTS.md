# What rdk needs to provide for the web app

The kinds and abilities that [rdk](https://github.com/jarrod-lowe/rdk) has to have before jmail's web app can be built
as [designed](ARCHITECTURE.md), in the order they are needed. Written 2026-12-30, against rdk's `main` at commit
`4e7e689`. It replaces the first draft, and is numbered afresh.

**This says what, and not how.** How definitions look, which AWS features to use, and whether two items become one are
rdk's to decide. [Notes](#notes-for-whoever-builds-it) at the end hold what we learned about AWS on the way, to save
time. They aren't requirements.

**Something that can be added to several kinds is a kind of its own, and each kind that can use it is a separate item**
(the owner, 2026-12-30). A domain name is one.

[Core's list](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/RDK-REQUIREMENTS.md) is R1 to R31, and its
[five rules for everything](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/RDK-REQUIREMENTS.md#true-of-everything)
hold here too. This list is W1 onwards. **Before** is the work that can't start without the item. Some is in
`jmail-core`, by its number in [core's
plan](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md#goals-10-to-13-ready-for-a-client).

## A web site

For `jmail-web`.

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W1 | **Code checks: TypeScript.** The same as for Go: format, lint, types, tests, known vulnerabilities, and the same on a laptop | A bad example of each kind is stopped | The first code |
| W2 | **Kind: web site.** Serves a folder of files over HTTPS. The storage behind it can't be read directly. A path that isn't a file can be answered with the start page, but a missing file is an error. No deploy replaces or removes a site by mistake. No cost when idle, and a flood of visitors can't run up a large bill | A made-up path gives the start page, a missing script gives 404, and the storage refuses a direct request | The first deploy |
| W3 | **Web site: a build.** The project's own command makes the files, with exactly the package versions in its lock file. **It has no access to AWS,** as other people's code runs in it. It runs once, and every environment gets the same result | A package that isn't in the lock file stops it. Test and prod have the same files | The first deploy |
| W4 | **Web site: a step for each environment.** Before the files go live, the project's own command can add to them or change them. It is told the environment and the project's plain values for it, and can call addresses on the internet. It has no access to AWS either. If it fails, the deploy stops and the live site stays as it was | One build has different settings in test and prod. A step that fails changes nothing | The first deploy |
| W5 | **Web site: safe releases.** A new version appears whole, within a minute. The files of older versions stay for a number of days that the project sets. Files that keep their name from one version to the next are never served stale. An earlier version can be put back | A page opened before a deploy can still load the rest of its own version | The first deploy |
| W6 | **Web site: safe headers.** Always there, with nothing to set: browsers use HTTPS only, and no other site can show this one inside itself | Another site's frame stays empty | The first deploy |
| W7 | **Tests after a deploy: in a browser.** Part of R5. Tests can open the site that was just deployed, in a real browser. A failure in test holds back prod | A page that loads but shows nothing stops prod | The first deploy |

## A domain name

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W8 | **Kind: domain name.** One name under a domain that the owner has, different in each environment, with a certificate that renews by itself. The domain can be looked after outside rdk, and be shared by several projects. **A project can touch only its own names,** and none of the domain's other records, such as those for email. The name goes when what it points to goes | Test can't change prod's name, another project's, or an email record | W9 to W11 |
| W9 | **Web site: use a domain name** | The site answers on it, and the next plan shows no change | Anyone installs the app |
| W10 | **User pool: use a domain name,** for the login pages. A pool in use can be given one, but its passkeys stop working | Someone adds a passkey and logs in there | Core 10.1. Better before core 2.1, where the first passkeys are made |
| W11 | **HTTP API: use a domain name** | A signed call and one with a login token both work on it | Core 10.8 |

## An API that web pages can call

For `jmail-core`.

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W12 | **HTTP API: a route that is open on purpose.** One named route needs no login, and has a limit on requests of its own. It is easy to see in a review, and **every other route stays closed** | The route answers anyone. A flood of calls to it doesn't slow the others. No other route can be opened by the same permission | Core 10.8 |
| W13 | **HTTP API: calls from web pages.** Pages on the addresses we name can call it, different ones in each environment, and pages elsewhere can't. Browsers are told how long to remember that | A page on a named address gets an answer, and one elsewhere doesn't | Core 10.8 |
| W14 | **`lambda`: its own project's user pool.** A function can be given the pool's addresses and the ID of each client, as it can for another project's | A function gives the right client ID in each environment | Core 10.8 |
| W15 | **`s3-bucket`: use from web pages.** Pages on the addresses we name can upload and read files with a link, and pages elsewhere can't | A page uploads a file and reads it back | Keeping opened files for offline use, and core 12.3 |

These come after R11, which checks login tokens and isn't built yet.

## Live updates

For `jmail-core`.

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W16 | **Kind: live updates.** Tells open pages at once that something happened. Only the functions named can send. **Who may listen to what is decided by a check that the project writes,** which can read only the table rows it is given. Nobody can listen to everything. It takes the same login tokens as the API. A function can be given its address. No cost when idle | A message reaches the right listener within seconds. Another person's login is refused, and a listener can't send | Core 10.3 |

## Notifications

For `jmail-core`.

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W17 | **Kind: secret.** One value for each environment, set by the owner and left alone by deploys. It is never in the repo, Terraform's state, a plan or a log. Only the functions named can read it, and the pipeline can't. **When it is replaced, the old and the new can both be read for a while** | A named function reads it, and another function and the deploy roles are refused. It is unchanged after two deploys | Core 13.1 |

## Before anyone relies on it

| | What rdk needs to provide | Done when | Before |
| --- | --- | --- | --- |
| W18 | **Alarm and dashboard: web site.** R15 and R26 cover it, and show when it can't be reached or gives errors | A failure made on purpose sends an email | Others use it |

## Later

Worth not ruling out: sharing one CDN between a web site and an API, even one from another repo
([backlog](BACKLOG.md)); a domain name for live updates; and giving a new version to a few people first.

## Not needed

- Published addresses, for the web app. It [asks core](ARCHITECTURE.md#finding-core) instead.
- The page's limits on what it may load and connect to. The project writes those into the page, in W4's step.
- Pages made on a server, or counts of visitors.
- `kind: terraform`.
- Deploying a pull request to test before it merges.

## Notes for whoever builds it

What we found in AWS's documentation, rdk's code and the Terraform provider. None of it has been tried. Use it or not.

| | Found |
| --- | --- |
| W2 | CloudFront has a Free plan: 1 million requests and 100 GB a month, and no charge for going over, though it may slow down. **An account can have 3,** and each environment needs one. It has no logs, takes only AWS's own cache and header policies, and must have a WAF web ACL. Terraform can set it with `aws_pricingplanmanager_subscription`, from provider 6.69.0. Pay-as-you-go includes 1 TB and 10 million requests a month, without those limits, but a flood is charged for |
| W2 | A CloudFront Function can turn a path that isn't a file into the start page. Custom error pages do it too, but would also hide a missing file. Storage that CloudFront may read but not list answers 403 for one, not 404 |
| W5 | `aws s3 sync --delete` removes files that an open page still needs. Upload the files with a name of their own first, and the start page last. `sync` compares size and time, not content. Emptying the cache is free for 1,000 paths a month, and `/*` counts as one |
| W6 | AWS's managed `SecurityHeadersPolicy` does both |
| W7 | rdk's tests after a deploy will be Go tests, and browser tests are usually TypeScript |
| W8 | CloudFront and Cognito want the certificate in `us-east-1`, wherever the rest is. We expect an HTTP API to want it in its own Region (not checked) |
| W9 | One Free plan covers one domain |
| W10 | Cognito wants the parent of the login name to have an address (an A record). A passkey belongs to the whole login name |
| W11, W13 | An HTTP API still answers on the address AWS gave it. It checks tokens itself, so that is safe |
| W12 | Today an approved permission for one open route opens any route of the project's APIs, by rdk's own notes, as AWS can't limit it to one. rdk also measured that its limit on requests counts the whole API |
| W15 | S3 needs CORS rules, naming the exact address. Showing a picture or downloading by link needs none |
| W16 | AppSync Events can do this, in Sydney. Terraform has the API and its namespaces. A connection lasts 24 hours at most. We couldn't find out whether it closes when a login ends, so test that |
| W17 | SSM or Secrets Manager. If Terraform makes the value, it is in the state |
| W18 | CloudFront's measurements are kept in `us-east-1` |
