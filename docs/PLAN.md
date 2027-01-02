# Plan: a first, simple app, and what comes next

How to get from nothing to reading a real email in the browser, as small pull requests, and then to [using more of
jmail](#what-comes-next). **Agreed with the owner on 2026-12-31.** It is for `test` only: prod waits until near the end,
probably after sending works (the owner, 2026-12-31).

It moved ahead of most of [core's
plan](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md) (the owner, 2026-12-31), so
that real mail can be tried in a UI early.

## What the first version does

| It does | It doesn't yet |
| --- | --- |
| Log in, stay logged in, and log out | Change anything. Marking as seen came [straight after](#what-comes-next), as Web 8 |
| Show the inbox: the newest 50 threads | Older threads, search, labels or places. All came [later](#what-comes-next) |
| Open a thread, and show each email safely | Write or send |
| Show an email's pictures when asked, and open its attachments | Work offline, install, or notify |

- **The code is kept.** It is the start of the real app, in React. The [local store, sync and service
  worker](ARCHITECTURE.md#inside-the-app) go underneath it later.
- **It runs in an ordinary browser tab,** on a phone and a Mac.
- **It looks like the [mock-up](../mockups/three-stages/index.html)**: its colours, type and cards, as one plain list.
  Its places came with [Web 9](#web-9-places).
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
| Web 7 | web | [Listens to them](ARCHITECTURE.md#live-updates), and **removes the check every 30 seconds**. Coming back to the page or reconnecting still fetches what shows, as a message can be lost | Core 10.3 | A new email shows within seconds with nobody touching the page, and a page left open asks core for nothing by itself |
| Web 5 | web | "Show pictures", attached pictures, and opening attachments | Web 4 | Nothing remote loads before the button is pressed |
| Web 6 🔑 | core, web | The [browser test after a deploy](ARCHITECTURE.md#tests), with a test login and a made-up email of its own to open. One PR in each repo, core's first | Web 5, and an rdk release with W6 | A page that breaks on purpose fails the deployment |

**The first version is finished** when a browser test logs in and opens a made-up email after every deployment, and the owner has
read a real email with a passkey on a phone and a Mac.

**Web 2 is done** (2027-01-01): the owner logged in with a passkey on a phone and a Mac, and was still logged in the next
day.

**Web 3 is done** (2026-12-31): the owner's real inbox showed on a phone and a Mac, and so did a new email.

**Web 4 is done** (2026-12-31): the owner read real email in `test`, on a phone and a Mac. A [set of attack
emails](../tools/attack-emails/README.md) did nothing in Chromium.

**Web 5 is done** (2026-12-31): in `test`, the owner showed the pictures of a real email, and opened and saved attached files.
In Chromium, with invented mail, nothing remote loaded before the button was pressed.

**Web 7 works in `test`** (2026-12-31): when the owner moved a thread on one device, the other followed at once. A new
email showed by itself [22 seconds](BACKLOG.md#check-how-long-an-email-takes-to-show) after the owner pressed send in Gmail.

**A new message shows in a [thread that is open](ARCHITECTURE.md#a-thread-that-is-open),** and that works in `test`
(2026-12-31): the owner tried it with a reply. They asked for "New message below" then, and that works in `test`
too.

**Web 6 is done** (2026-12-31): the [browser test](ARCHITECTURE.md#the-browser-test-after-a-deploy) passed in the pipeline after
a deploy to `test`. For the other half, the pipeline's own script ran on a computer against the site in `test`, with the
app's script blocked and a made-up token. Both tests failed, and so did the script. No broken page was deployed.

**Live updates moved up to straight after Web 4** (the owner, 2026-12-31). Web 7 has its number because it was added last.

## What comes next

Agreed with the owner on 2026-12-31, so that they can use more of the app in `test`. Prod still waits. In this order, beside
the steps above that aren't done. Core's plan has [the same
order](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md#the-order-from-here).

| | What you can then do | Needs from core and email | Waits for rdk |
| --- | --- | --- | --- |
| 1. Web 8 | [Mark threads seen and unseen](#web-8-seen-and-unseen) | Core 5.1, done | |
| 2. Web 9 | [See each place, and move threads between them](#web-9-places) | Core 5.2, done | |
| 3 | [See mail older than the newest 50, and a count on each place](#step-3-older-mail-and-counts) | Core 5.4, 5.7 and 10.4, done | |
| 4 | [Use your own labels and flags](#step-4-labels-and-flags), and [change many threads at once](#many-threads-at-once) | Core 5.5, done | |
| 5 | Have your own rules label and move new mail, through core's API and not in the app | Core 6.14, 6.15, 6.23 and 6.18 | |
| 6 | [Work with your rules, put a thread off until a date, sweep in batches, use the keyboard, and write notes and next steps](#step-6-rules-a-day-batches-shortcuts-and-notes) | Core 6.12, 6.24, 6.25, 11.1 to 11.3, 11.7 and 11.8, and note 11.4 | |
| 7. Web 22 | [Search](#web-22-search) by text, and then with filters too | Core 6.1 to 6.6, and 6.8 for the filters, done | |
| 8 | [Write drafts, reply and send](#step-8-write-and-send) | Core 12.1, 12.4 and 12.8 to 12.10, `ses-mail` 12.11, and email 12.5 | R34, for core 12.10 |

- **5, 7 and 8 were settled later that day** (the owner, 2026-12-31), and 6 on 2027-01-01.
  Before that, sending came before labels and search, and rules had no place here.
- **5 needs nothing from the app.** Having rules that run and can be edited through the API is far more urgent than a UI editor
  for them (the owner, 2026-12-31). The editor is in step 6.
- **A status such as "Failed" is a label that a rule puts on,** and not a mark of its own in the app
  ([why](BACKLOG.md#a-status-beside-the-labels)).
- **Step 7 is Web 22,** in two PRs (the owner, 2027-01-02): first [the text](#web-22-search), and then the filters.
  A button to find the filters by came after that. All of it works in `test`.
- **Sending waits for R34,** which lets core tell `jmail-email` to send. R17 to R23 are released. The numbers are from [core's
  list](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/RDK-REQUIREMENTS.md).
- **Writing a note comes before sending** (the owner, 2027-01-02). Both create a message in the same way, and a note needs
  no delivery.

### Web 8: seen and unseen

**Done** (2026-12-31): the owner tried it in `test`, and it worked.

- **The app says "unseen" and "seen", and never "unread" and "read"** (the owner, 2027-01-02): "We don't know if the user
  actually read anything". It is the one term everywhere, also in core's API, and what was agreed before with the other words
  is said with these now. It supersedes the words, and not what they stand for.
- **The envelope is the mark of what is unseen** (the owner, 2027-01-02): on a card, on a card for one sender, and on a
  message in an open thread. It is the icon that Unseen and "Mark unseen" have. It supersedes the word "New" on the cards and
  the dot on the messages. A screen reader says "Unseen".

- **Opening a thread marks it seen,** once its messages show. In a tab that nobody can see, that waits until somebody looks
  at it.
- **Each suspect message that is unseen stays so** until the user asks for it, and the others are marked. This supersedes, on
  2026-12-31, "if the newest message that came in is `suspect`, the thread stays unread until the user presses 'Show it anyway'
  on that message" (the owner). See [one message](#one-message-seen-or-unseen).
- **"Mark unseen" at the top of an open thread** marks its newest message, and goes back to the list. Opening the thread again marks it seen again.
- **A change shows at once,** and then as core answers it. If core refuses or can't be reached, the thread goes back to how
  it was. The list says so only for "Mark unseen", as nobody asked for the other.

### One message, seen or unseen

**Done** (2027-01-01), as agreed with the owner on 2026-12-31, from sketches. They tried it in `test`, and it worked. It needs
core 5.6, and **core has to be deployed first**.

- **A thread is unseen if any message that came in is.** Until then, only the newest counted.
- **Each unfolded message that came in has "Mark unseen",** beside its addresses. Pressing it stays in the thread. The message
  gets the envelope, also when it is folded, and the button becomes "Mark seen".
- **The mark stays until the user next opens the thread,** which marks it seen again. "Refresh" there isn't opening it, so
  what is unseen stays so, and only messages that are new to the app are marked.
- **Opening a thread marks all its messages seen that had arrived,** also those that are folded.
- **A suspect message that is unseen stays so** until the user presses "Show it anyway" or "Mark seen" on it. The app can't know
  of one that is on an older page, so that is marked with the rest.
- **The list, the counts and Unseen follow at once.** If core refuses, the message goes back to how it was, and a line says so.

### The controls of a long thread

**Done** (2027-01-01): the owner tried it in `test`, and it worked. It is as agreed with them on that day, from
sketches. In a long thread they had to scroll all the way up to reach the controls.

- **One row under the tabs stays there while the thread scrolls:** the way back to the list, Unseen, Flag, Label, Trash and
  Spam. It replaces three rows, two of them under the title. Moving was in reach already, at the bottom.
- **Each is an icon and a word,** also the way back. They are quieter than the row of places, so that moving stands out.
- **The title and the thread's labels scroll away,** to keep the row small.
- **In a very low window, such as a phone on its side, the row scrolls away too,** as little of the email would show.

### Web 9: places

**Done** (2026-12-31): the owner tried moves, Undo, the row in an open thread, Trash and a second device in `test`, and it
worked. The swipe came after that. That works in `test` too, on the
owner's phone.

- **Tabs:** Sweep, Now, Waiting (Listen, Desk, Think, and since [Web 17](#web-17-put-a-thread-off-until-a-day) Later) and Everything (All, Unseen, Archive, Trash, Spam).
- **The first place is called Sweep** (the owner, 2026-12-31). "Inbox", which the app said until then, was only a stand-in.
  Core's ID for it is still `inbox`.
- **Each place has its icon wherever the user picks one** (the owner, 2027-01-02): in the row of places, the parts of
  Waiting and Everything, and the filters. Sweep's is a broom. The tabs and the cards have words only, and so do the parts
  on the narrowest phones, which don't have room for both. On a phone the icons of Waiting's parts are over the words.
- **One "Move" button on each card** opens the row of places, as in the
  [mock-up](../mockups/three-stages/index.html). Archive is just one of them. The same row is at the bottom of an open
  thread. It shows the thread's own place greyed, marked "Here".
- **Swiping a card left opens the same row** (agreed with the owner, 2026-12-31), with a finger or a pen. Swiping right, or a
  tap elsewhere, closes it. A swipe never moves a thread, however long it is. "Move" stays, and nothing changes for a mouse.
- **The swipe is our own code, with no library.** Those we looked at only measure the finger, and the hard parts would still
  be ours.
- **Nothing has a button to go back to Sweep.** Only Undo puts a thread there again.
- **Trash and Spam are quiet buttons,** in an open thread only. Since 2027-01-01 they are in [the row at its
  top](#the-controls-of-a-long-thread).
- **After a move you are back at the list.** A line there offers to undo it for about 10 seconds, and nothing asks "are you
  sure".
- **A move and its undo are ordinary moves.** Core decides on them with its rules, so the app shows the place that core
  answers with.
- **If core puts it somewhere else,** the line says where, and why: something new came in, or a rule said so. If core
  refuses, or can't be reached, the card comes back, and a line at the bottom says why until the user closes it.
- **An undo waits for core's answer to the move,** though it shows at once. If core refused the move, no undo is sent.
- **The line stays** when the user goes to another list or opens a thread. An undo has no undo of its own.
- **"Refresh" in an open thread** gets that thread again too.
- **Not in it:** "A day" (now "Later"), keyboard shortcuts, batches and folding. They are in
  [step 6](#step-6-rules-a-day-batches-shortcuts-and-notes).

### Step 3: older mail and counts

Agreed with the owner on 2026-12-31. Two PRs: first the counts, then older mail.

**The counts work in `test`** (2026-12-31): the owner moved threads, and the numbers followed. The app needs core 10.4, as it
can't open without `counts` in core's answer.

- **A place's number is how many threads are there,** seen or not, as in the
  [mock-up](../mockups/three-stages/index.html). Before, Sweep's was only those that are unseen. The number is in a coloured
  pill if some are unseen, and plain if none are.
- **On Sweep, Now, Waiting, each part of Waiting, and Unseen.** Not on Everything, All, Archive, Trash or Spam, where it would
  only grow. An empty place has none.
- **They add up all the accounts.** With several, each account's name has its own number beside it.
- **A move or a seen mark changes them at once,** and then they follow what core says.

**Older mail works in `test`** (2026-12-31): with 125 invented emails, the owner scrolled to the oldest, and got the older
messages of a long thread. It needs core 5.7.

- **Older threads come by themselves,** 50 at a time, when the user is within three screens of the end. With one
  screen, the owner got to the end before they came (2026-12-31). If they can't be got, the page says so, with "Try again".
- **Sweep doesn't have this any more.** It shows [a batch at a time](#web-14-sweep-in-batches), which supersedes it there
  (2027-01-01).
- **With several accounts, each has a "Show older" button** in place of that, as nobody would ever get past the first.
- **What was loaded stays, and is kept up to date,** also when the user opens a thread and goes back, which returns to the
  same spot. Another tab, or a reload, starts from the newest 50 again.
- **A long thread has "Show older messages" at its top.** What is on the screen stays where it is.

### Step 4: labels and flags

The owner agreed on 2026-12-31 what it does, from sketches. Two PRs: first labels and flags, then [many threads at
once](#many-threads-at-once).

**Labels and flags work in `test`,** where the owner tried them (2026-12-31). They need core 5.5, and **core has to be
deployed first**: the app can't open without `labels` in core's answer.

- **A card shows the thread's first two labels,** in the order of their names, and "+1" for how many more there are. A thread
  that is flagged has a small star before the time.
- **An open thread has "Flag" and "Label" in [the row at its top](#the-controls-of-a-long-thread),** and its labels under its
  title. Until 2027-01-01, the two were beside the labels.
- **"Label" opens a list to tick,** where typing finds a label or makes a new one. The ticks take effect together when it
  closes, however it is closed. Then a line says what changed, with "Undo", as after a move.
- **Undoing a label that was just made takes it off the thread,** and the label itself stays.
- **The flag has no such line,** as pressing the button again is the undo. If it fails, a line says so.
- **Everything has "Flagged", and "Labels",** which opens the list of labels, each with how many threads it is on. One label
  shows at a time, at an address of its own.
- **"Manage labels" adds, renames and deletes.** Deleting asks first, and says how many threads will lose the label. It can be
  undone for about 10 seconds. If its name was taken meanwhile, the app says so.
- **A label can't have the name of a place or a part of the app,** such as "Desk" or "Unseen", nor that of another label,
  whatever the capitals. The app checks that first, and core decides.
- **A thread can have 9 labels, and an account 200.** Those are core's limits, and for now deleted labels count too.
- **A thread in Trash or Spam keeps its labels and its flag,** but is in no label's list, and not in Flagged.
- **With several accounts, each has labels of its own.**
- **Not in it:** colours, more than one label at a time, and rules.

#### Many threads at once

Agreed with the owner on 2026-12-31, from sketches. **It works in `test`,** where the owner tried it
(2026-12-31).

- **A tap on a card's round letter chooses it.** From then on a tap anywhere on a card chooses it or not, and opens nothing.
  "Move" is hidden, and a swipe does nothing.
- **It ends** when none is chosen, with the close button or Escape, after a move, and when the user goes to another page. It
  doesn't come back with the page.
- **A bar at the bottom** says how many are chosen, and has Move, Label, Flag, Seen, Trash and Spam. "Move" shows the row of
  places, with "Back".
- **"Choose all" takes those that have loaded, up to 100,** as core changes 100 in one call. The bar says so if there are more.
- **Flag and Seen do it to those that need it.** If all have the flag, the button takes it off. If none is unseen, the button
  marks them unseen.
- **A label that only some have shows as mixed,** and left alone it stays as it is on each. With several accounts, labels can
  only be put on threads of one account at a time.
- **After Label, Flag and Seen the threads stay chosen,** so that the user can do more with them. Each has a line with "Undo",
  as with many threads nobody can see all of what changed.
- **One line says how many it was done to,** such as "Moved 12 to Archive", and how many it wasn't, and why: "2 stayed, as new
  mail came in".
- **Undo gives each thread back its own place, labels or flag,** and leaves alone those that didn't change. After "Seen" it can
  only mark the newest message unseen.
- **New mail isn't chosen by itself,** and a thread that leaves the list isn't chosen any more.

### Smooth changes

**Done** (2027-01-01): the owner tried it in `test`, and it worked. It is as agreed with them on that day, from a copy of the
app with invented mail. Before, everything changed abruptly.

- **Cards glide to their new spots.** One that leaves slides out to the right and fades, and one that comes slides in from the
  left. They can be pressed while they move.
- **Older threads that load at the end of a list just appear,** and so does a whole list.
- **A thread comes in a little from the right, and its list comes back from the left.** Another list fades in.
- **Notices, the row of places, the menu and dialogs** slide or fade in.
- **What goes away goes at once,** except cards. When a message unfolds, what it says fades in, and the messages under it still
  jump.
- **It takes 0.22 seconds,** and so does the glide after a swipe.
- **Nothing moves if the device is set to reduce motion.**

[How it works](ARCHITECTURE.md#what-moves), and why there is no library for it.

### Step 6: rules, a day, batches, shortcuts and notes

Agreed with the owner on 2027-01-01, from what the [mock-up](../mockups/three-stages/index.html) has and the app doesn't.
**This says which steps there are. The details of each are settled when it starts.**

| | What | Waits for |
| --- | --- | --- |
| Web 10 | See your rules, turn them on or off, reorder and delete them. An open thread says which rule moved or labelled it | |
| [Web 11](#web-11-starting-rules-that-are-new-or-have-changed) | Offer the starting rules that are new or have changed | Web 10 |
| [Web 12](#web-12-make-and-change-a-rule) | Make and change a rule, or start one from an email | Web 10 |
| Web 13 | Show what a rule would match | Web 12, and core 6.24 |
| [Web 14](#web-14-sweep-in-batches) | Sweep a few threads at a time, with "Archive these" for those that you didn't move | |
| [Web 15](#web-15-one-senders-threads-in-one-card) | Fold together the threads from one sender | Web 14 |
| [Web 16](#web-16-keyboard-shortcuts) | Keyboard shortcuts, and a list of them | Web 14 |
| [Web 17](#web-17-put-a-thread-off-until-a-day) | Put a thread off until a day, and see what is coming back | Web 11, and core 6.12 and 6.25 |
| Web 18 | Write a note, change it and delete it. The form is made from what [the type says it needs](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/TYPE-CONTRACT.md#fields-that-come-later), so that it works for any type that only saves | Web 11, core 11.8, 11.1, 11.2 and 11.7, and note 11.4 |
| Web 19 | Next steps, in a thread and on its card | Web 18, and core 11.3 |
| [Web 23](#web-23-contacts-and-blocking) | See your contacts, add and change them, and block whoever sent an email | |

- **Two lines of work can go side by side,** as they change different files: Web 10 to 13, and Web 14 to 19. Each is in the
  order of its numbers, and the first of each can start now.
- **Web 11 comes before Web 17 and 18,** as core brings a thread back, and puts a note in its thread, by new starting rules.
  An account that has its rules doesn't get those by itself.
- **Left for later:** redo, remembering on every device what you left in Sweep (core 10.5), and rules that set a timer or add
  a next step.
- **Core's steps are in [its own
  plan](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md#rules-in-the-app-days-and-notes).**

#### Web 10: your rules

Agreed with the owner on 2027-01-01, from three designs. Two PRs: first the page of the rules, then which rule moved or labelled a
thread. **Done** (2027-01-01): the owner tried both in `test`, and they work. They change only the app.

- **It shows what the steps of a rule say, and nothing that the app worked out** (the owner, 2027-01-01). The rules in the
  [mock-up](../mockups/three-stages/index.html) say things that can't be known from the steps, so **its pages for rules aren't to
  be followed,** in Web 11 to 13 either.
- **"Rules" in the menu opens the page.** It has one list for each event, in the order that the rules run. A rule opens to its
  description and its steps, one line for each.
- **Two buttons move a rule up and down.** There is no dragging. A switch turns it on or off.
- **"Delete" doesn't ask first.** "Undo" shows for about 10 seconds, and puts the rule back where it was.
- **A rule that core doesn't run says so in red,** such as one that uses a deleted label. There are no other warnings.
- **Core's own rules are below, set apart,** and can't be changed.
- **The names in the steps are those that core gives for a language** (core 6.27). The app has none of its own.
- **Each account has rules of its own.**
- **An open thread says what rules did to it,** under its labels, such as "Label School: by School" and "Moved from Listen to Now:
  by Answers". The name opens the rule, and from there "Conversation" goes back.
- **That is only what is so now:** the labels that are on the thread, its flag and its place. What the user did has no line, nor has
  a new thread that is in Sweep as no rule chose a place. If jmail itself brought it back from Trash, a line says so.
- **Not in it:** making or changing a rule, which is Web 12.

#### Web 11: starting rules that are new or have changed

Agreed with the owner on 2027-01-02, from sketches. Three PRs, which change only the app: the names that a rule gives to a timer's
values, then the page of the rules, then the dot in the menu. **Done** (2027-01-02): the owner tried it in `test`, and it works.

- **Nothing in an account changes by itself.** The app compares its rules with core's [starting
  rules](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/RULES.md#when-starting-rules-change), and
  the user decides.
- **"Starting rules you don't have" are in a closed section,** over core's own, with how many there are. They aren't called new,
  as core can't say whether jmail added one later or the user deleted it. There is no "No": one that isn't wanted stays there.
- **"Add" puts one where a new account has it,** and turns it on.
- **A rule whose starting rule has changed says "Changed".** It opens to the user's steps and the new ones, and the lines that
  differ are marked in both. If the user had changed the steps, it says so first.
- **"Use these steps" takes the new steps and their description.** The rule's name, its place and whether it is on stay.
- **"Keep mine" is remembered by core,** so the rule isn't offered again until it next changes.
- **A rule with other steps than its starting rule has a quiet "See the starting steps",** and can still change to them.
- **Adding a rule and using new steps can be undone.** "Keep mine" has no "Undo", as core can't forget that the user saw the new
  version. "See the starting steps" is the way back.
- **Undoing a deletion keeps the rule a copy of its starting rule.** If that has changed since, the rule comes back as one that
  the user keeps as it is.
- **A dot on the menu and beside "Rules"** says that there is something that this browser hasn't shown yet. Opening the page
  clears it, once the rules are there.

#### Web 12: make and change a rule

Agreed with the owner on 2027-01-02, from sketches. Four PRs, which change only the app:

| | What | |
| --- | --- | --- |
| 1 | Change a rule | Built |
| 2 | Make a rule, with a **+** in the list | Built |
| 3 | Start a rule from an email | Built |
| 4 | Set and read the values that a rule names itself, for a timer | Built |

Changing a rule:

- **"Edit" turns the card of a rule into its editor.** It has the name, the description and the steps. Each step stays a line, and
  one at a time opens to its fields. Steps can be added, moved and deleted. The rules that an account started with can be changed
  like any other.
- **Nothing changes until "Save", which waits for core.** Then the editor closes, and there is an "Undo" for the name, the
  description and the steps. "Cancel" throws the changes away.
- **What isn't saved stays while the user looks at something else in the app.** Closing or reloading the tab loses it, after the
  browser's own warning, and so does logging out.
- **All that can be chosen comes from core,** with core's explanations. The app has no list of its own. What the app doesn't know
  shows, and stays as it is.
- **Core makes the final check,** and what it finds wrong shows at its step. The app only finds what is empty, and a value that
  no step above gives.
- **There are no warnings** of what a rule could do. Core's explanations are there to read.
- **One certain thread shows, and can't be searched for.** Only a rule that starts from an email can have "This conversation".
- **The editor makes no labels,** so far.
- **If a rule is changed on two devices, the last one saved wins,** as core doesn't check. Only what the user changed is sent, so
  a new name on one device and new steps on another both stay.

Making a rule:

- **A line with a + is between the rules, before the first and after the last** (the owner's idea). It makes a rule there, with no
  steps. So there is no "New rule" button, and no question of where it goes.
- **There is one unsaved new rule at a time.** The lines are hidden until it is saved or cancelled. It can be moved up and down
  before that. What isn't saved of it stays as it does for a change.
- **"Undo" deletes it again,** unless what it says was changed since.
- **A new rule is on once it is saved,** and acts only on what happens from then on.

Starting a rule from an email:

- **"Make a rule" is on each message that came in.** It lists what the message has: who it is from, the domain, each address that
  it is to, the subject and the kind of sender. Nothing is ticked, and each tick becomes an `if`. If it isn't proven who sent the
  message, it offers what the message claims.
- **The editor then opens with an empty "Do",** under the sender's name. The rule goes just below the last one that has a "Join
  thread" step, as a rule above that can't label or move the thread. If there is none, it goes last.
- **An unsaved new rule isn't replaced.** "Make a rule" then says that there is one, with a way to it. One that nothing was written
  in gives way.
- **Such a rule can have "This conversation"** wherever it takes a certain thread. Once it is saved, it says "one certain thread",
  as nothing says what that thread is about.
- **Of the rules that join a message to a thread, the first wins.** The app doesn't work out what rules mean (the owner), so it says
  nothing of that. The user can move the rule.

A timer's own values:

- **"Set timer" has "A value of its own",** up to 10 times. The user writes a name for it, and says what it is: a text, a number, yes
  or no, a place, a label, or a value from a step above. It can be renamed, changed and taken out.
- **A value is read under the name that it was set with,** such as "Timer › next" (the owner).
- **After "Run Timer" the names that the account's rules set or read can be chosen,** and another can be written. Nothing says whether
  any rule sets that one, as a timer can also be set by hand.
- **Nobody can tell what sort such a value is before the rule runs,** not even core. So it can be compared with anything, and used
  wherever core says that it may be. If rules set one name to different sorts, it is in the list once.
- **Where anything can be, a text has quotes,** so that “3” isn't taken for 3.

#### Web 14: Sweep in batches

Agreed with the owner on 2027-01-01, from sketches. **Done** (2027-01-01).

- **Sweep shows up to 13 threads at a time,** the newest first. They are evened out, so 14 come as 7 and 7. The next batch
  shows by itself once the last card has gone, with a line that says so.
- **After the last card,** "Don't need these 9?" has "Archive these 9" and "Leave them and show the next 11". On a wide screen
  that is beside the list, and stays in sight. Choosing threads hides it.
- **"Archive these" only moves the threads.** Whether they are then seen is up to the rules (the owner, 2027-01-01), and that
  is a step of core's.
- **Both can be undone,** and so can moving the last card. Undo brings back the batch that there was.
- **If a rule marked a thread seen as it moved,** Undo of any move marks its newest message unseen again (agreed with the owner,
  2027-01-01). Core's answer to the move says so, and nothing more is sent otherwise. The rules for that are step 6.26 of core's.
- **Those that were left come round again after all the others,** the longest left first. They are remembered until the app
  is opened anew. Doing so on every device needs core 10.5.
- **New mail waits behind a button, "Show 2 new",** so that nobody archives what they haven't seen. If it isn't pressed, they
  are first in the next batch. New mail in a thread that was left makes that one new again.
- **At the end it says "That's all the new mail",** with buttons to Now and Waiting. New mail shows there at once.
- **There is no list with all of Sweep,** and "Choose all" takes the batch. The number in the tab is still all of Sweep.
- **With several accounts, each has batches of its own.**

#### Web 15: one sender's threads in one card

Agreed with the owner on 2027-01-01, from sketches. **Done** (2027-01-01): the owner tried it in `test`, and it works.

- **In Sweep, two or more threads from one sender are one card.** It has the sender, "4 threads", and what the newest three are
  about, and has [the envelope](#web-8-seen-and-unseen) if any is unseen. It is where the newest of them would be.
- **Only bulk mail and organisations fold,** by the kind of sender that core gives. People, unknown senders and notifications,
  such as GitHub's, never do. A rule can set the kind, so who folds is up to the rules.
- **One sender is one address,** whatever names came with it, and the card shows them all. A thread that two people wrote in
  stays on its own.
- **Pressing the card unfolds it,** and then each thread has its own card inside. It stays so after opening one of them, until the
  next batch or a reload.
- **"Move", a swipe and the round letter are for all its threads,** with one Undo. If new mail came in to one, that one stays.
- **A batch has up to 13 cards** in place of 13 threads, and up to 100 threads. This changes Web 14. The numbers on the buttons
  are still of threads.
- **New mail from the sender waits behind "Show 2 new",** and then joins the card.

#### Web 16: keyboard shortcuts

Agreed with the owner on 2027-01-02. **Built,** and to be tried in `test`. It changes only the app.

| Keys | What they do |
| --- | --- |
| `J`, `K` | The next card, and the one before. In an open thread, its messages |
| `Enter` | Opens the card, or closes the message |
| `Esc` | Closes what is open, stops choosing, or goes from a thread back to the list |
| `1` to `5` | Move to Now, Listen, Desk, Think or Later |
| `A`, `#`, `!` | Move to Archive, Trash or Spam |
| `E` | In Sweep, goes to "Archive these 9". A second `E`, or `Enter`, archives them |
| `F`, `U`, `L`, `X` | Flag, mark seen or unseen, label, choose |
| `Z` | Undo |
| `G`, then `S`, `N`, `W` or `E` | Go to Sweep, Now, Waiting or Everything |
| `G`, then `2` to `5` | Go to Listen, Desk, Think or Later, by the numbers that move a thread there |
| `/`, `?` | Search, and the list of shortcuts |

- **They are for the chosen threads,** or else for the open thread or the card that has the focus. On a folded card they are for
  all its threads.
- **`J` and `K` don't go on to another thread,** as opening one marks it seen.
- **`E` takes two presses,** as it archives a single conversation in Gmail. Holding it down counts as one.
- **They do nothing while the user types,** while a dialog or the menu is open, or together with Ctrl, Cmd or Alt. On the pages
  of the rules and the contacts only `G`, `Z`, `/` and `?` work.
- **`Esc` leaves the search box,** and what was typed stays there.
- **One switch turns them all off,** at the top of the list, as single keys can go off by accident, above all with voice
  typing. They are on until then. Each browser remembers it, also after a log out, until core can keep settings (core 10.9).
- **The list is in the menu too,** but not on a device that has only touch, unless they are off.
- **Writing and replying get keys when they are built.** Redo is for later.
- **To be tried in Safari:** keys after a click in an email ([why](ARCHITECTURE.md#keys)).

#### Web 17: put a thread off until a day

Agreed with the owner on 2027-01-02, from sketches. Two PRs. **Both are built, and the owner is trying them in `test`.**

- **The place is called "Later",** in the row and as a part of Waiting (the owner, 2027-01-02, after seeing it in `test`). It was "A
  day" in the row and "Coming back" in Waiting, which took two lines on a phone.

**The first PR: put it off, and see what is coming back.**

- **"Later" is in the row of places,** between Think and Archive, on a card, a folded card, an open thread and for chosen
  threads. It opens "Which day?".
- **Two weeks of buttons, from tomorrow.** Pressing one puts the thread off at once. A line says "Put off until Friday 8
  January", with Undo.
- **"Or a later day" is the browser's own date field.** An iPhone may ignore its limits, so the app checks the day itself and
  says what is wrong. Core takes up to 400 days ahead.
- **A day starts when the account says it does,** in the account's time zone. The dialog says "Its time comes at 7 am that day".
  If chosen threads are of accounts with different hours, it leaves out the hour.
- **"Later" is the fourth part of Waiting.** It is in groups by day, the soonest first. A thread whose time has passed is
  under "Today" until a rule moves it, which takes up to an hour. One without a time is last, under "No day".
- **The number on the Waiting tab leaves these out,** as there is nothing to do for them yet. The part has its own number.
- **In a thread that waits, "Later" says which day,** and pressing it changes that. In Everything and in a search, its card
  says "Coming back 4 Jan".
- **Undo puts back the day too,** after any move. A thread that waited without a day has no Undo when it is moved out, as core
  takes none back without a time.
- **There is no warning if no rule would bring a thread back** (the owner, 2027-01-02). The app can't know what the rules will
  do, so a warning would be "so unreliable as to be useless and noisy". That is why the dialog says only when its time comes,
  and not where it goes.
- **A timer on a thread in another place doesn't show.** Rules can set those.
- **A calendar to jump to a day in "Later"** isn't there, and can come if the list gets long.

**The second PR: what came back is on top of Now.**

- **It is under "Back today" and "Came back earlier",** the last to come back first. The others are below, under "The rest", in
  the order they had. If nothing came back, there are no headings.
- **It is any thread that a rule moved from Later to Now,** as its time came or as somebody answered. One that the user
  moved to Now isn't back, and that includes an Undo.
- **A thread stays there until it is moved again.** "Today" is by the account's own clock, from midnight to midnight.
- **The app gets all of Now,** as what came back can be on any page.

[How it works](ARCHITECTURE.md#threads-that-wait-for-a-day).

#### Web 23: contacts, and blocking

Agreed with the owner on 2027-01-02, from sketches. Two PRs, which change only the app:

| | What | |
| --- | --- | --- |
| 1 | The page of your contacts, to add, change and delete them | Built |
| 2 | Block from an email, and get from an email to the contact | Built |

The page of the contacts:

- **"Contacts" in the menu, beside "Rules", opens it.** Each row has the name, the addresses and the labels of a contact, in core's
  order. A contact without a name has its first address as its title.
- **A whole domain is an address too.** `@shop.example` shows as "Everyone at shop.example". There is no warning about a domain that
  strangers share, such as that of a big mail provider.
- **Contacts with the label "Blocked" are in a list of their own,** at the end, under the name that the label has now. If the account
  doesn't have that label, there is no such list. The app knows the label by its ID, and a label of the user's own that has the same
  name isn't it. **Choosing another label for this is to be a user setting,** kept in core's app settings (core step 10.9), which
  aren't built.
- **Pressing a contact opens it in a dialog,** with its name, its addresses and the account's labels to tick. "Add a contact" opens the
  same, empty.
- **The app says only what it does itself.** So the dialog says that the labels are "For your rules to go by", and that they aren't put
  on mail. The app never looks at the rules in connection with this, and says nothing about them: what they do with a label is theirs.
- **Nothing changes until "Save", which waits for core.** An address that is typed and not added yet counts too. What is wrong shows
  at its field, and what was typed stays. If another contact has an address, the dialog says which one.
- **The app checks an address only loosely,** and core makes the final check.
- **Saving, adding and deleting each give an "Undo".** "Delete" doesn't ask first. Undoing it adds the contact again, without the labels
  that were deleted since.
- **A deleted label that is still on a contact never shows,** but counts as one of the 9 that it can have, as on a thread.

Blocking:

- **Each message that came in has "Block", or "Unblock",** if the account has the label. It is "Unblock" if the sender's contact has
  the label. That is the closest match alone, as for core: the whole address, then its domain, then each domain above. Until the
  contacts are known, neither shows, and nothing waits for them or says so.
- **"Block" opens a dialog to choose whom:** the sender's address, which is chosen at first, or everyone at its domain. Whoever isn't a
  contact yet becomes one. Only for an address does it get the name that came with the mail.
- **If they are a contact already, the label goes on that contact,** so it covers all its addresses. The dialog lists those first. A
  contact for the domain isn't theirs: blocking only the address makes another.
- **The sender's own contact goes before that of a domain.** So for everyone at the domain the label goes on both, and the dialog says
  so. It also names others there who have a contact of their own without the label, as it isn't for them.
- **A tick box, which is ticked, moves this conversation to Spam too.** It isn't there if the conversation is in Spam already.
- **One "Undo" is for both.** If only a part of it happened, the app says which, and "Undo" is for that part. If nobody was blocked,
  nothing is moved, and the dialog stays open.
- **"Unblock" acts at once. They are still a contact,** and the app says so. If the contact is for a whole domain, it names that.
- **The sender's address is a link,** to the contact that it belongs to, or to a new one that is filled in. That doesn't need the label.
- **The app says what it did, and never what happens to new mail.** If the conversation ends up somewhere else than in Spam, it says
  where, and not why.

Left out: blocking from a card in a list, a search box on the page, and your own name for somebody in place of the one that came with
the mail.

[How it works](ARCHITECTURE.md#contacts).

### Web 22: search

**Done** (2027-01-02): the owner tried the search and its filters in `test`, and they work. Both are as agreed with them on
that day, from sketches. Two things were agreed after they had tried them: **the button for the filters,** as they didn't find
them while those only showed once something was searched for, and **"Done" in their dialogs,** as it was odd to accept a
filter with the X.

- **A button in the band, on every page, puts the cursor in the search box.** The box is at the top of Everything, over
  its parts, and "Search all mail" is in it. On a phone the parts hide while the results show. The cross empties the box,
  and goes back to Everything.
- **It searches only on Enter, "Search" on a phone's keyboard, or the magnifying glass in the box,** and never while you
  type. Each search costs, and core allows 200 an hour.
- **The results are in core's order, the best match first,** and not by date. Each says which place it is in. A line over
  them says how many there are, or "The best 50 matches", as core gives no more.
- **A result that has none of the words says "Close in meaning".** If none of them has any, the line over them says that
  in place of the cards. If nothing is found, it says "No email matches this".
- **Core may manage only the words for a moment.** Then a line says so, and that searching again later may find more.
- **You can do everything with the results** that you can in a list. One that you move stays, with its new place, unless
  it goes to Trash or Spam. Undo works too.
- **A result opens at the message that fits best.** "Search" goes back to the same results, at the same spot, without
  another search. A suspect message is still behind its warning.
- **Only "Refresh" searches again.** New mail doesn't come into the results, and neither do changes made on another
  device. If it fails, the old results stay.
- **After too many searches** it says at what time you can search again.
- **What you searched for is in no address,** and the app keeps no list of recent searches. A reload, Back and Forward
  bring it back in that tab, until you log out.
- **With several accounts, each is searched,** and its results are under its name. One that fails hides nothing of the
  others.
- **Showing which words matched waits for core 6.28.**

**The filters** are in a row under the box, which "Filters" in the box opens and closes on every page that has the box:

- **The row starts closed, and then stays as you left it** until you reload the page or log out. While it is closed, the
  button is filled in and says how many of the filters are set.
- **You can choose them before you search.** They wait until there are words or a sender. Enter without those says "Type some
  words, or choose who it's from." A reload forgets what waits.
- **From, time, place, label, Unseen and Flagged.** One that is set is filled in, and says to what. An email has to fit
  them all.
- **Unseen and Flagged search at once,** if there are words or a sender. The others open a dialog.
- **"Done" in a dialog uses what was chosen,** and searches once, if anything changed. The X, Escape, a press around the
  dialog and the browser's Back change nothing.
- **"Done" says what is wrong,** and the dialog stays, if the dates can't be searched or what was typed isn't a whole
  address. Until then nothing is said about a date, as it may be half typed. An address that wasn't added yet is added.
- **From** has the people in the results, or in the list that shows, to tick, and takes any whole address. It can be any
  of up to 10. With a sender the box can be empty, and then the newest mail from them is listed.
- **Time** is any, the last 7 days, 30 days or 12 months, or days that you choose.
- **Place** is any of those that you tick, Trash and Spam too. Without those two ticked, nothing in them is found.
- **Label** is all of those that you tick. They have to be of one account, and only that one is searched.
- **They stay while you search for other words.** The cross clears them too. If nothing fits, "Clear the filters" does.
- **If core didn't look at everything,** a line under the results says so, with "Search further back" when it can. That
  adds what is older under what is there. It never does so by itself.

[How it works](ARCHITECTURE.md#search).

### Step 8: write and send

The split was agreed with the owner on 2027-01-02. The details, and sketches for a phone and a Mac, are settled when each
starts.

| | What you can then do | Waits for |
| --- | --- | --- |
| Web 20 | Write a new message or a reply, and find the draft again on another device | Web 18, core 12.1 and 12.9 |
| Web 21 | Send it, cancel within a few seconds, and see whether it went. If a rule holds it, see why, and go back or send it anyway | Web 20, and core 12.4, 12.8 and 12.10. Email 12.5, before a real email goes |

- **Nothing in the form is only for email,** as for a note. The type says which fields it has, and whether it sends.
- **Attachments and finding people as you type** come after the first email has gone, with core 12.3 and 12.2. Each gets a
  step of its own then.
- **A signature is the app's,** so that you see it as you write. It is [for later](BACKLOG.md#a-signature).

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
- **The browser test has a made-up account of its own,** as core's tests compare the totals of theirs before and after.
- **The CDN is on CloudFront's Free plan.** AWS allows three in an account, for all its projects, and each environment takes
  one. Another project had one of them on 2026-12-31.
