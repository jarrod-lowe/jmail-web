# Architecture

How the web app is built, delivered and connected to `jmail-core`. **Agreed with the owner on 2026-12-30.** Only
the login, the lists, live updates, reading a thread with its pictures and files, marking it or one message seen or unseen,
moving it, its labels and flag, the page of the rules, and searching by text are built. **[The first version](PLAN.md) has only
part of it:** no local store, sync, service worker or offline use. Which domain names to use is still open, and until then
the app is at the address that AWS gives it.
[RDK-REQUIREMENTS.md](RDK-REQUIREMENTS.md) has what this needs from rdk.

## The shape

**This repo makes static files, and has no server of its own** (the owner, 2026-12-30). TypeScript is built into
JavaScript, stored in S3, and served by CloudFront on [our own domain name](PLATFORMS.md#decisions-for-the-owner).
There are no functions, tables or queues here.

In rdk that is three definitions: `typescript` compiles the app and names the bucket to publish to (the owner,
2026-12-30), `s3-bucket` holds the files, and a CDN serves them.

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

**Core tells the app how to connect** (the owner, 2026-12-30). The `typescript` definition holds one address for each
environment: that of
[`GET /v1/clients/web`](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md#how-a-client-connects)
on core's API, which needs no login. `web` is this client's name there. Any other client has its own.

1. **The deploy calls it,** and gets the API's address, the login pages, the client ID, where file links point and, later,
   live updates.
2. **It checks the answer.** Everything must use `https` or `wss`, and be on an address that this repo expects. A wrong
   one could send people to a false login page. The log shows what changed.
3. **It writes a settings file, and the page's limits on what it may connect to,** and puts both in S3 with the
   JavaScript. The build knows none of this, so the same build goes to test and then prod.
4. **The app reads the file when it starts.** The page says which one, as the file has a new name each time that what is
   in it changes. So a page and its settings always belong together. The service worker keeps a copy, so it is quick and
   works offline.

- **Core and this app can be in different AWS accounts,** as nothing but a web address joins them.
- **Core is deployed first.** If the call or the check fails, the deploy stops and the live site stays as it was.
- **A change in core needs a deploy here.** Core keeps old addresses working until then.
- **Why the app doesn't make this call itself:** it would be one more at every start, and the page's limits have to be
  known before the page loads.

## Inside the app

| Part | What it does |
| --- | --- |
| **Screens** | Draw only from what is stored on the device, so they are quick and work offline |
| **Local store** | Recent mail, in the browser's own database (IndexedDB). Wiped at logout |
| **Sync** | Fetches what changed. The user's own changes show at once, and wait in a queue to be sent |
| **Service worker** | Opens the app offline, and shows notifications |
| **Email frame** | A sealed frame for each email, where no script can run |

- **The types for each call are generated from core's OpenAPI document,** so a mismatch fails the build.
- **React** (the owner, 2026-12-31).
- **So far the lists are kept only in memory,** and nothing of them is saved on the device. Sweep comes with
  `GET /v1/startup`, when the app opens, when the user comes back to it, and when they press "Refresh" (the owner,
  2026-12-31). Each other list is fetched when it shows, and at those same times while it does. `refresh` in
  `src/session.ts` is the one way to fetch the list that shows again.
- **It is fetched again when core says that something changed** ([below](#live-updates)). This supersedes "every 30 seconds
  too, while its tab can be seen" (the owner, 2026-12-31).
- **A thread that is open is fetched again too,** when core says that it changed and when the user comes back, and [what is
  new is added](#a-thread-that-is-open). This supersedes "it is fetched once, when it opens" (the owner, 2026-12-31).
- **A change to a thread shows at once, and then as core answers it.** If core refuses or can't be reached, the thread goes
  back to how it was. Until there is a [queue that is kept](#offline), a change is tried twice and not saved.
- **Changes to one thread go to core in order,** each after the answer to the one before. That includes marks on its
  messages.
- **Whether a message is seen is worked out in the same way,** from what core gave last and the changes since. The app doesn't
  know the unseen messages on older pages that it hasn't fetched, so there core's answer says whether the thread is unseen.
- **"Seen" is core's mark, and "in sight" is what the browser says is on the screen** (`inSight` in the code). The first follows
  from the second, but for a suspect message, and for one that the user marked by hand.
- **One request can change many threads** of an account, and core answers for each of them. `changeThreads` in
  `src/session.ts` is the only way to change any.
- **Core saves many threads in several steps,** so a call that failed may have changed some. The app sends it up to three times
  in all, with the same body and key, and each time core does more. If that fails too, the app fetches the list again. It waits
  15 seconds for each answer, and core takes up to 10.
- **A list that was asked for before core answered a change may be older than it,** so there the answer counts, unless the
  list has a newer message. A list asked for after that is believed in full. So the app keeps each list as core gave it,
  and works out what shows from that and the changes since, in `src/changes.ts`. That also puts a moved thread in its new
  list.
- **A count doesn't say whether it has a change that was on its way.** So counts that were asked for, or came, during a
  change aren't used. The app works from the last ones before it, and asks once more when no change is on its way.
  It also asks again after a change to a thread that didn't come with the counts, as it can't know how that was counted.
- **Each list has an address of its own,** with only fixed words in it, such as `/waiting/desk`. A label's has its ID, and not
  its name: `/everything/label/<label>`. The browser's history
  remembers which list a thread was opened from, by that address. What [a search](#search) was for is in no address.
- **A thread has one too,** `/threads/<account>/<thread>`, with only IDs in it (the owner, 2026-12-31). So
  Back, a reload and a new tab work as on any site. The page's title stays "jmail", as the browser saves titles in its
  history.

### Labels

[What the user sees](PLAN.md#step-4-labels-and-flags) was agreed on 2026-12-31.

- **The names come with `GET /v1/startup`.** A thread has only the IDs of its labels, so a label that is renamed or deleted
  changes everywhere at once. An ID that has no name isn't shown.
- **A change to a label shows at once, and then as core answers it,** as a change to a thread does. That is in
  `src/labels.ts`. An account's changes to its labels go to core one after the other.
- **A new label has an ID of the app's own until core answers,** which never goes to core. A thread that is to have it waits for
  that answer.
- **How many threads each label is on is asked for only while it shows,** and again after each change meanwhile.
- **Core can say that a label isn't there any more,** if another device deleted it. Then its list says so.

### Rules

[What the user sees](PLAN.md#web-10-your-rules) was agreed on 2027-01-01. The page is at `/rules`, and one rule is at
`/rules/<account>/<rule>`, which opens it there.

- **Core is asked for the rules while their page shows:** when it opens, when the user comes back, and with "Refresh". Core
  sends no live update when they change. Apart from that, it is asked only for the dot, and for the name of a rule that a thread
  tells of.
- **A change to the list shows at once, and then as core answers it.** All calls about the rules of an account go one after the other, so
  no answer is older than what the app knows. That is in `src/rules.ts`.
- **If a change fails, the app gets the rules again.** They say whether it was done all the same. If not, a line says why.
- **A rule that the user is changing is a draft,** which `src/session.ts` keeps in memory until they save or cancel. So it stays
  while another page shows, and goes at logout. `src/draft.ts` has all that can be done to one and what can be chosen in it, and
  `src/edit.tsx` shows it. While there are changes, the page has the browser ask before it closes.
- **"Save" sends only what the user changed,** and is the one change that waits for core. Core says where a mistake is with a
  path, such as `/steps/2/args/place`, and a code for why. The app finds the step by that, and has words of its own for a code
  that it doesn't know. The mistake goes once the user changes that step.
- **A new rule is a draft too,** one for each account. Its place is kept as the IDs of the rules around it, so it stays right when
  another device changes the list. The app makes its ID from its name, in `src/starting.ts`. If another rule has that, or core
  keeps it for itself, the app tries the next by itself.
- **A rule from an email starts with what core would say of that email,** which `src/facts.ts` works out as core's `message` module
  does. So `from` and `domains` are there only if the sender is proven, and is the only one. Core gives the app no domains, so
  only the part after the @ is offered, which core always lists. The names, and how each is compared, come from core. The app itself
  knows the event, the module, "Join thread" and the keys of those values.
- **`/rules/<account>/+` opens the page at the new rule.** If there is none, as after a reload, it is only the page.
- **The draft keeps the ID of the email's thread,** so that the editor can offer it. Core never gets to know that it was from there.
- **Core keeps nothing of a deleted rule,** so "Undo" makes it again, beside the rules that were around it. Core takes only the
  newest version of the starting rule that it was a copy of. So if that has changed, it comes back with its own steps, as a copy
  of the newest. If the undo fails, it can be pressed again.
- **The app works out what to offer of [the starting rules](PLAN.md#web-11-starting-rules-that-are-new-or-have-changed),** in
  `src/starting.ts`. It gets them from `GET /v1/default-rules` with the rules, each time. It compares the steps, so a rule that
  has the newest ones is offered nothing, whatever version core has noted for it. Without them, the rest of the page works.
- **The dot is worked out once for each version of the starting rules,** in `src/starting-dot.ts`. `GET /v1/startup` gives the
  version. If the browser has noted another, the app gets the starting rules and those of every account, once the page shows, and
  nothing waits for that. There is a dot if an account lacks a starting rule, or has one whose newest steps its user hasn't
  seen. The version is noted if there is neither, or when the page of the rules has shown them all. If any can't be had, nothing
  is noted, and the next refresh tries again. The note is for the browser, whoever logs in, and holds nothing of an account.
- **If core says that a starting rule isn't the newest,** the app gets them again, changes nothing, and says so.
- **Core can make a label that an added rule names,** so the app then gets the accounts again.
- **The words come from the steps alone,** and every name in them from core: modules, values, actions, comparisons, events,
  places, "yes" and "no". `GET /v1/rule-parts` gives them in the language that the app asks for, which is that of its page. So far
  that is English. `src/words.ts` puts them together. This supersedes "the app puts spaces in core's names" (2027-01-01).
- **The names are asked for with the rules,** each time. The browser keeps them, and core then only says that they are still
  current. Until they come, or if they don't, the rules show, and can be turned on or off, moved and deleted. Only the steps and "Edit"
  are missing.
- **The tests and the stand-in use what core really gave,** in `src/rule-parts.sample.json`.
- **Which rule did something to an open thread** comes from the thread's labels, each of which says who put it on. That is in
  `src/which.tsx`. The app gets the rules only if such a line needs a name, once each time that a thread is opened, and again if
  a rule turns up that it hasn't asked about. Without them the line says "a rule", and nothing else changes.
- **What is being read stays where it is when those lines change.** Most browsers see to that themselves, and for the others the app
  scrolls.
- **A value whose name a rule chose shows under that name,** such as `what` in `timer.what`. Only core says where there can be
  such values, and which names they can't have.
- **Values that a rule names are of core's kind `value`,** which is written as a text, a number, yes or no, or an ID. Core says in
  `takesOwn` how many a step can have and which names are kept, and in `givesOwn` which module gives them. How long a name can be,
  and of what, is only in its API document. The names to choose from are worked out from the account's rules, in `src/draft.ts`.
- **While a name is being written it can be one that is there already.** The draft then has it with a space at its end, which
  can't be saved, so that neither value is lost.
- **An ID is never shown.** For a label that isn't there, or anything that core gives no name for, the page says so.

### Contacts

[What the user sees](PLAN.md#web-23-contacts-and-blocking) was agreed on 2027-01-02. The page is at `/contacts`. Which contact is open,
and what is in it, is in no address, and nothing of the contacts is kept on the device.

- **Core is asked for them while their page shows:** when it opens, when the user comes back, with "Refresh", and when a [live
  update](#live-updates) names no thread, as that is also how core says that contacts changed.
- **All calls about the contacts of an account go one after the other,** in `src/contacts.ts`, as with the rules. Each change waits for
  core's answer. Only a deletion shows at once.
- **"Save" sends only what changed.** The addresses and the labels are whole lists for core. So a label of the contact that the app
  doesn't know is sent back with the others, as it may be a deleted one, which comes back if it is restored.
- **Core makes the final check,** and names each mistake by its path, such as `/addresses/1`. If another contact has the address, core
  gives that one's ID, and the app gets the contacts again if it doesn't know it.
- **A new contact goes to core with a key,** and if there was no answer, saving the same again uses the same key. So it is never
  added twice.
- **Undoing a deletion adds the contact again,** and it gets another ID. If it turns out that it was never deleted, it just stays.
- **An open thread needs them too,** to say who is blocked. They are asked for when it opens, if that wasn't done since the last live
  update that names no thread, or if there are no live updates, and again when such an update comes meanwhile. The thread never waits
  for them. If they can't be got, "Block" isn't there and the address is no link.
- **Whose an address is, the app works out as core does,** with `contactOf` in `src/contacts.ts`. So `@shop.example` is also for
  `mail.shop.example`, and never for `evil-shop.example`.
- **Blocking waits for core before the thread moves,** so nobody seems to be blocked who isn't. The sender's own contact goes first, and
  nothing else happens without it. Taking it back does both at once. Without an answer, the contacts that core has then say whether it
  happened.
- **Which label says "blocked" is decided in one place,** `blockedLabel` in `src/contacts.ts`, by its fixed ID.

### Search

[What the user sees](PLAN.md#web-22-search) was agreed on 2027-01-02. The results are at `/everything/search`, whatever was
searched for.

- **The results are a list that only the user gets again.** Each search costs, so nothing else ever searches: no live
  update, no return to the page and no Undo. Those still fetch Sweep and the counts. `search`, `searchAgain`, `searchBack`
  and "Refresh" in `src/session.ts` are the only ways.
- **A search is sent once.** If there is no answer, or an error, the app doesn't send it again by itself, as it does a
  change. The one exception is a label that is gone, below.
- **The app keeps what core gave, and when it was asked for that,** as it does for any list. The user's own changes since
  are worked out on top of it in `src/changes.ts`, so they show at once and never go back. No other thread is added, and
  the order stays core's.
- **A result stays until the next search,** also if it doesn't fit a filter any more. Only one that goes to Trash or Spam
  leaves, unless the user asked for that place, as core looks there only then.
- **Each combination of words and filters is a search of its own.** `keyOf` in `src/filters.ts` says which are the same.
  All since the login are kept in memory, so Back and Forward don't search again. Asking for the same again does.
- **Times are worked out when the search is sent,** so "Last 7 days" moves on with "Refresh". Days that the user chose
  start and end where the device is.
- **Each account answers by itself,** so one that fails or is slow hides nothing of the others.
- **A label is of one account.** With one in the filters, the others aren't searched, and don't show.
- **A label that is gone is left out.** The app drops those that it knows are gone before it searches. Core answers 404
  for any other. Then the app asks for the account's labels, drops those that aren't there, and searches once more. That
  404 doesn't count towards core's limit.
- **How far core looked** comes as `completeBackTo`. "Search further back" sends the same query with that as `before`, and
  its results go under the others, with no thread twice. They go when the user searches again.
- **What was searched for is never in the browser's history,** as the browser keeps and shows that. The entry has a short
  random ID, and the words and filters, with the senders' names, are by that ID in the tab's `sessionStorage`, and in
  memory. `src/entry.ts` does this, and `readWanted` checks what it reads. An ID without a search goes to Everything. All
  of it goes to core in the body of a POST.
- **Filters that wait for words or a sender are only in memory.** Those chosen on a list are in `src/app.tsx`, with whether
  the row is open, and go with the login. Those chosen on results are in the box itself, and go with that page.
- **After a log out nothing of it is left.** The app can't wipe the entries of the history behind the page that shows, but
  they have only IDs. It wipes the searches when the user logs out, and when a login ends.
- **If the browser refuses to store the searches,** search still works, and only a reload loses it.
- **A thread from the results has the ID of the message that fits best** in its entry of the history. The app gets older
  messages until that one is there. If it never comes, the thread opens as any other does.
- **When there can be more searches** comes from core's `Retry-After`, which core lets the page read. A 429 without core's
  `rateLimited` is from AWS, and counts as any other failure.

### Batches of Sweep

- **Sweep shows [a few threads at a time](PLAN.md#web-14-sweep-in-batches).** `src/batches.ts` works out which, from the list
  as it is now, for each account. It is kept only in memory.
- **A batch keeps its threads** until none of them is in Sweep, and then the next one begins. A thread that leaves and comes
  back is in it again, as after Undo. If it has a newer message it is new, unless the user moved it and core left it there.
- **Each thing that can be undone remembers the batches before it.** Undo puts those back first, and then changes the threads.
- **Sweep's older pages come by themselves,** once what is left is too little for the next batch. Other lists get theirs as
  the user scrolls. Sweep also keeps its pages while another list shows, as its batch goes on.

### One sender's threads in one card

- **[Folding](PLAN.md#web-15-one-senders-threads-in-one-card) is only how Sweep shows threads.** Core knows nothing of it, and
  they stay separate there.
- **`src/folds.ts` says who folds, and is the only place that does:** a thread whose `senderKind` is `bulk` or `organisation`,
  and that only one address wrote in. A rule can change `senderKind`, so the rules decide, and the app has no list of
  senders.
- **A batch has up to 13 cards, and never more than 100 threads,** as core moves no more in one call. A card that doesn't fit
  waits for the next batch with all its threads. Only a sender with more than 100 is split.
- **Only threads that the app has can fold.** Nobody knows who wrote those on older pages, so each counts as a card until it is
  there. If that leaves too few cards, the app gets more pages. So the number in "Leave them and show the next 12" is a
  guess until then. Older threads of a sender in this batch come in a later one, as a card of their own.
- **Which cards are unfolded is kept in memory,** with where the user left the list, and is for one batch.

### Threads that wait for a day

[What the user sees](PLAN.md#web-17-put-a-thread-off-until-a-day) was agreed on 2027-01-02. Core's place for them is `day`.

- **Putting one off is a move to `day` with a timer,** `{at, values: {next: {id: "now"}}}`. Core's starting rules read `next`
  when the time comes, and move the thread there. The app does nothing then.
- **Any move clears the timer in core,** unless it sets one, and `src/changes.ts` shows the same at once. So what takes a move
  back sends the old timer's `at` and `values` again. Core takes a time that has passed, so a late Undo works.
- **Core refuses a move to `day` without a timer,** also of a thread that is there. So Undo of the first day that such a thread
  got sends `clearTimer` and no place.
- **"Later" and Now are fetched whole,** each time, as core has the thread with the latest message first, and the soonest or
  the last that came back can be on any page. Leaving such a list keeps all its pages. `src/groups.ts` has the order and the
  groups of both, and a list that is there is fetched and kept like that.
- **What came back is known by the label of Now on the thread:** its `from` is `day`, and its `by` isn't `you`. Its `at` is when.
- **When the user moves a thread, `src/changes.ts` takes off the label of the place before** at once. It says how the thread came
  there. That of the new place comes with core's answer.
- **`src/days.ts` is the only code that turns days into moments and back.** It uses the account's `timeZone` and
  `dayStartsAt`, and never the device's zone. If the clocks skip that hour, the day starts an hour later.
- **The library for that is [@internationalized/date](https://www.npmjs.com/package/@internationalized/date)** (the owner,
  2027-01-02), from Adobe. It is about 4 KB. The browser's own `Temporal` would do, but Safari has it only since December 2026.
- **There is no library for the calendar** (the owner, 2027-01-02). react-day-picker adds 21 KB and has one publisher, and the
  browser's own date field does what is needed.

### Older mail

Core gives a list, and the messages of a thread, 50 at a time, and says where the next page starts. [What the user
sees](PLAN.md#step-3-older-mail-and-counts) was agreed on 2026-12-31.

- **The app keeps the pages of a list as core gave them,** one after the other from the newest.
- **A fetch of the list gets them all again,** from the newest, each from where the one before it ended. So a page can't
  miss a thread that moved from one to the next. They replace the old ones together, once there are at least as many threads
  as there were, so what the user scrolled to doesn't go.
- **A thread that is on two pages shows once,** as the later page has it.
- **A page can be empty and still not be the last.** Then the app goes on to the next.
- **Leaving a list for another leaves only its first page,** except for [Later and Now](#threads-that-wait-for-a-day). Opening a thread and going back leaves them all.
- **The older messages of an open thread are put above it.** If so many came in while it was open that core's first page has
  none of those that show, the app gets the pages between too.

### Live updates

[Core tells the page which threads changed](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md#live-updates),
over a WebSocket to AWS AppSync Events. The owner agreed on 2026-12-31 how the page uses that:

- **A message is only a reason to fetch.** For now any message fetches the list that shows, and the
  [counts](PLAN.md#step-3-older-mail-and-counts), whichever threads it names. An open thread is fetched only if the message
  names it, or can't say which.
- **It fetches each time that it begins to listen,** as a message may have been lost before that. So what shows is
  fetched twice when the app opens: startup is what names the channels, and something may change before the page listens to them.
- **The user's own change comes back as a message too.** It costs one more quiet fetch, and [what core answered
  counts](#inside-the-app) if that fetch is older.
- **One fetch at a time, and they start at least 2 seconds apart.** A message during a fetch makes one more after it. The
  page doesn't say that it is refreshing. The list and the open thread each keep to this, and don't wait for each other.
  A list with [older pages](#older-mail) takes a call for each, so its fetches start that many times 2 seconds apart.
- **A tab that nobody can see stays connected, and fetches nothing** until the user comes back.
- **A connection that breaks is made again,** after waits that grow to about a minute, and at once when the network or the
  user comes back. One that is silent for longer than AWS says it may be counts as broken.
- **After a minute without updates the page says so,** beside "Refresh".
- **The connection never outlives the login.** It closes at a logout, in every tab, before Cognito is told. AWS doesn't end it
  by itself when a login ends. Each new connection and channel gets a token that still works.
- **If a connection fails before AWS takes it, the next one gets another token,** as this one may have been refused. The
  browser can't tell that from a network that failed, so that happens at most every 5 minutes.
- **`src/live.ts` has AppSync's protocol,** and `src/pace.ts` decides when to fetch.

**The library that connects again is [partysocket](https://www.npmjs.com/package/partysocket)** (the owner, 2026-12-31), at
exactly 1.3.0. Its code is in Cloudflare's PartyKit repository, npm lists one publisher, and its last release was in June
2026. It adds about 3 KB, compressed. Not chosen:

- **AWS Amplify,** which has the protocol too: 56 KB, and about 100 packages.
- **reconnecting-websocket,** which partysocket comes from: nobody has looked after it since 2022.

### A thread that is open

- **A new message is added at the bottom,** and what is being read doesn't move (the owner, 2026-12-31). What is unfolded,
  the pictures, the focus and the picked text stay as they are, and no email's frame loads again.
- **So one that is late is at the bottom too,** until the thread is opened again. A message that shows stays, also if
  core leaves it off as there are too many. [Older ones](#older-mail) come above, and what is being read doesn't move then
  either.
- **The thread's place follows,** so one that was moved on another device stays open, with "Here" at its new place.
- **If it can't be fetched, it stays as it is,** and nothing says so. If core says that it isn't there any more, the page
  says that in place of the mail.
- **A new message counts once its first line has been in sight,** above the row of places, in a tab that somebody can
  see. Until then a move or a mark says to core that the user doesn't know of it. So core can keep the thread from
  going to Archive with it.
- **Until then a button says "New message below",** or how many there are (the owner, 2026-12-31). It lies over the mail, above
  the row of places and any other notice, so nothing moves when it comes or goes. It counts the user's own messages from
  elsewhere too, and doesn't say who a message is from, as that may be forged. Pressing it goes to the first one that
  hasn't been in sight, and so does the focus.
- **Once it has been in sight, that message is marked seen, and no other** (the owner, 2026-12-31). So a mark that the user
  made on another message stays, here or on another device. A [suspect one](PLAN.md#one-message-seen-or-unseen) waits for the
  user. This supersedes "the thread is marked read".
- **What the user marked by hand the app never marks itself,** until the thread is opened again. That goes for a new message
  that they marked before it had been in sight, too.
- **The envelope shows which messages are unseen,** also if that changed on another device. Core gives the newest 50 again, so
  the envelopes of older ones stay as they were. What is unfolded doesn't change with it.

### The types from core

`typescript/web/src/core-api.ts` is made by
[openapi-typescript](https://github.com/openapi-ts/openapi-typescript), and names the commit of jmail-core that it came
from. It has only types, so none of it reaches the browser. It is made by hand when core's document has something the app
needs, and the pipeline only compiles it.

- **It never runs in a pipeline step that has a token** (the owner, 2026-12-31). It isn't among the app's packages, so
  it runs in none.
- **The project has ended, and gets no more fixes** ([September
  2026](https://github.com/openapi-ts/openapi-typescript/issues/2874)). It was chosen all the same, as it reads only our own
  document. If it stops working, `openapi-typesafe` made the same types from it.

To make it again, in an empty directory on a computer with no tokens that matter, with jmail-core and jmail-web beside each
other in `$repos`:

```sh
commit=$(git -C "$repos/jmail-core" rev-parse origin/main)
git -C "$repos/jmail-core" show "$commit:api/openapi.yaml" >openapi.yaml
npm_config_before=2026-09-01 npm_config_ignore_scripts=true npx --yes -p openapi-typescript@7.13.0 -p typescript@5.9.3 \
  openapi-typescript openapi.yaml -o types.ts
{ printf '// Made by openapi-typescript 7.13.0 from api/openapi.yaml in jmail-core, at commit\n// %s.\n' "$commit"
  printf '// docs/ARCHITECTURE.md says how to make it again.\n\n'
  cat types.ts; } >"$repos/jmail-web/typescript/web/src/core-api.ts"
"$repos/jmail-web/rdk-managed/pipeline/typescript.sh" format
```

`npm_config_before` keeps every package it brings to a version from before that day.

### The look

**All styling is kept together** (the owner, 2026-12-31), as people may later choose a scheme of their own.

- **One theme file gives every colour, font, size and space a name,** as CSS custom properties. The rest of the app uses
  only the names, and a test fails on a colour written anywhere else. It is `typescript/web/src/theme.css`.
- **The font comes from our own site,** and light or dark follows the device.
- **Another scheme is another set of values** for the same names.
- An email brings its own styles, inside its frame. The frame takes the app's colours from the theme file, unless the
  email has colours of its own.

### What moves

[Things glide or fade](PLAN.md#smooth-changes) when they change. **It is our own code, with no library** (the owner, 2027-01-01).

- **`src/smooth.tsx` moves the cards.** It looks where each card is before and after a change, and lets it glide from the one to
  the other. The cards themselves move, so they can be pressed all the while. If something else changes meanwhile, they go
  on from where they are. A card in an unfolded one moves with that.
- **A card that has left is only a picture,** outside the list, that no key, press or screen reader can reach.
- **CSS does the rest,** at the end of `src/app.css`: each thing has a style for the first moment that it is there. Messages in a
  thread only fade, as the page scrolls to one of them while it opens.
- **The time, the curve and the distances are in the theme file.** With less motion the time is nothing, for the cards too.
- **Libraries that we looked at** (2027-01-01), the first two in Chromium:
  - React's own `ViewTransition` moves pictures of the cards, so presses were lost for 0.3 to 0.6 seconds after each move.
  - AutoAnimate made the cards on the screen jump by about 100 pixels when mail came in above them.
  - Motion would add about 50 KB to the 108 KB of code that the browser downloads. The part that takes a leaving card out of the
    list adds a `<style>`, which the page's limits stop.

### Keys

[The keyboard shortcuts](PLAN.md#web-16-keyboard-shortcuts) are in `src/keys.ts`, in one table that also makes the list that the
user sees.

- **Each page says what the keys do there,** with what its own buttons call. A key never has a way of its own to change
  something.
- **The library is [tinykeys](https://www.npmjs.com/package/tinykeys)** (the owner, 2027-01-02), at exactly 4.0.1. It is about
  1 KB, compressed, and needs no other packages. One person maintains it, and its last release was in September 2026. Not chosen:
  - **GitHub's hotkey,** which can't listen in an email's frame.
  - **TanStack Hotkeys,** which is far larger, and had its first full release in December 2026.
- **All that can follow `G` is in one entry of the table.** With one each, tinykeys would go on waiting for the others for a second,
  and take the next key for one of them.
- **A key that is pressed in an email is heard only in its frame.** So the app listens there too, and passes the key on to the
  page. The sandbox stays as it is, and no script of the email can run.
- **That works in Chromium, and may not in Safari.** [WebKit bug 218086](https://bugs.webkit.org/show_bug.cgi?id=218086) says that
  Safari doesn't call a page's own listeners in a frame without `allow-scripts`. We couldn't find out whether that is
  mended.

### Showing an email

Core gives [HTML that is safe by itself](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/EMAIL.md#parsing).
The frame is a second defence. It shows a small file of its own, and the app writes each email's HTML into one. The owner
agreed on 2026-12-31 that:

- **An email shows at its full height,** so a thread scrolls as one page. For that, the app has to measure what is in the
  frame, so the sandbox has `allow-same-origin`. **It never has `allow-scripts`,** as the two together would be no sandbox.
  Scripts in the email didn't run in Chromium, and the owner tried the frame in Safari on a phone and a Mac.
- **The frame has limits of its own,** in a policy that allows styles in the email, and pictures as below, and nothing
  else.
- **The app's own page never allows pictures from outside.** Only the frame does. This supersedes, on the same
  day, "the page itself has to allow pictures from any `https` address, as a frame can't be given more than its page has".
  That is so for a frame whose HTML is in the page (`srcdoc`), but not for one that shows a file of its own. Tried in
  Chromium: the page's policy only has to allow the frame, with `frame-src 'self'`.
- **Links open in a new tab,** which gets no hold on the app and isn't told where it came from.
- **An email with colours of its own is on white in dark mode too,** unless it has a dark version. Any other takes the app's
  colours.
- **A message that core calls `suspect` stays shut behind a warning.** Its HTML isn't in the page until the user asks, nor
  are its files, and no links to them are asked for.

#### Pictures

Agreed with the owner on 2026-12-31.

| What shows | The frame's file, in `typescript/web/public/` | Pictures may come from |
| --- | --- | --- |
| No pictures | `email.html` | The email's own HTML |
| Those that came with the email | `email-pictures.html`, narrowed by the app | The same, and the address of core's links |
| All, after "Show pictures" | `email-pictures.html` | Any `https` address |

- **Pictures that came with the email show by themselves,** as core has them and the sender learns nothing. The text doesn't
  wait for their links. If the links don't come, the email can still be read, and the user can try again.
- **Pictures from anywhere else load only after "Show pictures",** which is for that email only, until the thread is left. It
  tells the sender that the email was opened. An `http` address is changed to `https`.
- **The browser refuses the rest, and not only the app.** For the middle row, the app adds a second policy to the frame before
  it writes the email. A page keeps to all its policies, so this can only take away. It repeats `default-src 'none'`, as
  Chromium otherwise lets a `prefetch` link go wherever any picture may.
- **The app takes `meta` and `link` elements out of the email.** Core gives none. After "Show pictures", they could say where
  the pictures are shown, or fetch something as if it were one.
- **Another file means another frame.** A new address in the same frame would be one more step for the Back button. The new
  frame starts as high as the last, so the page doesn't jump.
- **After "Show pictures", a style could load a background picture too,** if core ever left one in. By then the sender knows.

#### Files

- **Attached files are listed under the email,** and core gives [a new
  link](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/PROTOCOL.md#files) at each press, as one
  lasts 10 minutes at most.
- **PDF, PNG, JPEG, GIF and WebP open in a new tab,** with no hold on the app. The tab opens empty during the press, as Safari
  allows no other time, and then goes to the link. Core has the browser save every other type.

**A height that goes by the frame's own** (`vh`) could make the two chase each other for ever. The app notices that, and lets
the email scroll inside its frame instead.

[tools/attack-emails](../tools/attack-emails/README.md) shows hostile emails in the built app, in each of these frames, and
proves that they do nothing. It also proves what the user sees of pictures and files.

## Offline

**Recent mail can be read and simple actions wait to be sent. There is no offline search** (the owner, 2026-12-30).

| | Offline |
| --- | --- |
| Lists | Every place, back about three months |
| Reading | Anything in New or Now, and anything opened recently |
| Attachments and pictures | Only those already opened |
| Moving, labelling, marking seen | Work at once, and are sent when back online |
| Writing | A reply stays as a draft on the device, and shows "Waiting to send" |
| Search, rules and settings | Need a connection |

- **The device never has the only copy,** except of what waits to be sent. The system may clear the storage, so the app
  shows when something is waiting.
- **Mail on the device is as safe as the device's own lock.** The app can't add much.

## Login

**It happens in the browser, and the app keeps it on the device** (the owner, 2026-12-30). People log in on Cognito's
own pages, and the app gets its tokens with a code and PKCE. The alternative, a small server that holds the login, would
end the rule that this repo has none.

- **The library is [oauth4webapi](https://github.com/panva/oauth4webapi)** (the owner, 2026-12-31). It is small, needs no
  other packages, and stores nothing itself, so the app decides what is kept. Only `src/login.ts` uses it.
- **The refresh token is kept in the browser's storage,** and lasts 30 days from the login. The access token lasts 15
  minutes, and is kept only in memory. The ID token is checked at the login, and then thrown away.
- **Only Cognito's answer that the login is over wipes it.** With no network, or with Cognito busy, the app stays logged in.
- **A script that got in could steal the login.** So the limits on what the page may load and connect to are the main
  defence, with the sealed email frame. No code is loaded from other sites.
- **The npm packages in the app are the other way in,** as one may hold a trojan. So the app uses few, none newer than 7
  days (proposed), and [package code never runs where there is a token](RDK-REQUIREMENTS.md#building-and-publishing-the-app)
  (the owner, 2026-12-30).
- **A refresh token works once.** Two open tabs must take turns to renew.
- **The app logs out of Cognito's own page as soon as it has its tokens,** or the next person at that browser could add
  a passkey of theirs.
- **Logging out** wipes the tokens and the mail from the device, and ends the login at Cognito. The device comes first, so
  that it works with no network. If Cognito can't be reached, the app says so.
- **The tabs follow each other:** a login or a logout in one is one in all.

## Deploys

- **One build goes to test, and the same files to prod** once the tests pass. There is no prod until near the end, probably
  after sending works (the owner, 2026-12-31).
- **An open app goes on working.** Each version's files have names of their own, and the old ones stay for at least 30
  days. That includes the settings file. The page itself and the service worker keep their names, and are always checked
  for a newer one. The page is put in place last.
- **A new version starts the next time the app is opened.** It never reloads by itself, as someone may be writing.
- **Going back** means deploying the earlier build again.
- **When the form of the local store changes,** the app fetches the mail again and doesn't convert it. What waits to be
  sent is always carried over.
- **Core must go on accepting older versions of the app,** as one may have been closed for weeks.

## Tests

| | What | When |
| --- | --- | --- |
| **Unit** | Sync, the queue and the local store, with no browser | Every push |
| **Browser** | The whole app against a stand-in for core, made from its OpenAPI document, with invented mail. Includes hostile emails, going offline, two tabs, updating, and accessibility checks | Every push |
| **After a deploy** | [A real browser on test](#the-browser-test-after-a-deploy) logs in with core's test login, then searches for a made-up email, and reads, marks and moves it. A failure holds back prod | Every deploy of this repo |
| **By hand** | Real phones, passkeys and a screen reader | Before a big change goes to people |

The app also runs on a laptop against the same stand-in, so nobody needs AWS or real mail to work on it.

### The browser test after a deploy

It is in [browser-tests/app](../browser-tests/app), and rdk runs it in Chromium with Playwright, in a container that reaches
only the site and the addresses in [web.yaml](../rdk/web.yaml).

- **It logs in as `web`,** a test login that core makes for this repo, with an account of its own. Core's tests after a deploy
  put one email in that account. So deploy core before this test can pass, and again after a wipe of test.
- **rdk answers in place of Cognito's login pages,** and the token that the app gets is a real one. So the app's login code
  and core's API are tested. Cognito's pages, passkeys and the app's return address aren't.
- **It passes whatever an earlier run left behind,** as rdk tries a failed test once more.
- **It runs only after this repo's deploys.** A change in core that breaks the app shows at the next one. Core's own tests check
  its calls after each of its deploys.
- **A search may find nothing,** as core may have stored that email before it had an index to search. So the test checks
  that the page shows what core answered, whichever it was. It does the same with a filter, for all places where the
  email can be.
- **It leaves out attached pictures,** as it can't reach where core keeps files.
