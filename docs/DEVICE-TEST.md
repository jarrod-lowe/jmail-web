# The device test: plan

**Planned on 2026-12-27. Nothing is built.** [A first, simple app](PLAN.md) now comes before it (the owner, 2026-12-31). So it
no longer chooses the toolkit, which is React, but its question is still open: is [one installable web app](PLATFORMS.md) good
enough on an iPhone, an Android phone and a Mac? The simple app runs in a browser tab, and tries logging in there. **It
doesn't answer part 2,** which is about the installed app.

**Tests 1 and 2, the list and the display of email, are dropped** (the owner, 2026-12-31). The real app has answered most of
what they were for. What is said of them below is kept only as a record.

It is a throwaway, in `spikes/device-test/`. **All its mail is invented**, and none of its code goes into the
real app.

## Two parts

| | Tests | Needs | When |
| --- | --- | --- | --- |
| **Part 1** | List, email display, notifications, writing, storage | GitHub Pages. No AWS and no cost | After the other design work |
| **Part 2** | Logging in with a passkey | The test user pool from [core's PR 2.1](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/IMPLEMENTATION-PLAN.md#goal-2-log-in-and-call-the-api), and an app client that returns to the test page | As soon as that PR is deployed |

**Part 2 is the bigger risk.** There are old reports of logins on iPhone finishing in Safari and not in the
installed app, which has its own storage. No confirmation of a fix was found. If it fails, core's login
design may need to change, so run it before core builds much on top of goal 2.

## What is built

One small app with a page for each test, and a **results page** that records the device, the measurements
and your answers, ready to copy out.

- **Toolkit: React with TypeScript,** and TanStack Virtual for the list. React has the widest choice of
  ready-made lists and editors, which are the two hard parts. Try another toolkit only if React is what fails.
- **Editors:** Tiptap and Lexical side by side, with a plain text box to compare against.
- **Hosting: GitHub Pages,** as installing and notifications need a real HTTPS address. The page is public.
- **Sending notifications:** a script run on the Mac, using a subscription copied from the device. Its key and
  the subscriptions stay on the Mac and are never committed.

## Part 1: the tests

Run each on the iPhone and Android phone as an installed app, and on the Mac in Safari ("Add to Dock") and
Chrome.

| | Do | Passes if |
| --- | --- | --- |
| **1. List** (dropped) | Fling through 50,000 threads of mixed height, jump to a date, open one and go back | No blank rows for longer than a blink, the jump takes under 300 ms, and going back returns to the same place |
| **2. Email display** (dropped) | Open eight awkward emails: a wide table, tiny fixed text, dark colours, a very long one, remote images, a script, a form, a broken one | All are readable without sideways scrolling of the page. No script runs, no form sends, and no remote image loads until asked. The frame fits its content with scripts off |
| **3. Notifications** | Send one with the app open, in the background, and closed. Send ten in a row, and one the next day | Each arrives within a minute, and tapping it opens the right thread in the app |
| **4. Writing** | Reply on each editor: autocorrect, dictation, select and paste from another app, a list, a link, and an edit inside quoted text | At least one editor loses no text, doesn't jump, and keeps the cursor above the keyboard |
| **5. Offline** | Turn on flight mode, open the app, read, archive a thread, then reconnect | It opens, saved mail reads, and the archive is sent once |
| **6. Feel** | Use it for ten minutes: back gesture, rotation, dark mode, large text, keyboard shortcuts on the Mac | You would be happy to use it every day |
| **7. Left alone** | Do this last. Save 200 MB, then don't open the app for 14 days | The saved data is still there. Losing it isn't a failure by itself, as the server has the mail, but the app must recover cleanly |

## Part 2: login

| | Do | Passes if |
| --- | --- | --- |
| **8. First login** | Log in with a passkey from the installed app | It comes back to the installed app, logged in |
| **9. Staying in** | Close it and open it the next day, and after 14 days | Still logged in, with no login page |
| **10. A recent login** | Ask for a fresh login, as deleting for good will | The passkey is asked for again, `auth_time` moves on, and it returns to the same screen |
| **11. Logging out** | Log out | Local data is gone, and opening the app asks for a login |

This is a login to the user pool only. It calls no jmail API.

## If something fails

| Fails | Then |
| --- | --- |
| List | Try another list library, then another toolkit |
| Email display | Look again at the frame and the cleaned HTML before anything else, as every option needs a web view |
| Notifications, on iPhone | Decide if they matter enough for a wrapper |
| Writing | Plain text replies at first, or a wrapper with a native editor |
| Feel, on one system only | Consider a wrapper for that system |
| Login coming back, on iPhone | Try other ways to return to the app, then a wrapper, then take it to core's design |

**Wrappers come in only for a failure that matters and that a wrapper fixes.**

## Pull requests

Tests come first where a test can check it: the list's jumps, the frame's blocking, and the offline queue run
in a browser in CI. The rest is checked by hand.

| PR | What | Done when |
| --- | --- | --- |
| 1 🔑 | The empty app, installable, on GitHub Pages, with the results page | It opens from the home screen on all three devices |
| 2 | List | Dropped |
| 3 | Email display | Dropped |
| 4 | Writing | Test 4 can be run |
| 5 | Notifications, and the script that sends them | Test 3 can be run |
| 6 | Offline and storage | Tests 5 and 7 can be run |
| 7 | Results of part 1, and the toolkit decision | `PLATFORMS.md` says decided, or what changed |
| 8 🔑 | Part 2, and its results | Tests 8 to 11 are answered |

🔑 needs you: PR 1 turns on GitHub Pages in the repo's settings. PR 8 needs the extra app client in core,
which is an AWS change, and a test user.

After part 2, turn off GitHub Pages and remove the app client.

## Decisions for the owner

| | Suggestion |
| --- | --- |
| 1. A public test page on GitHub Pages | Yes. It holds only invented mail |
| 2. React for the test | Yes |
| 3. Which devices | Your own. Note the models and system versions, as results depend on them |

## Sources

Read as search summaries on 2026-12-27, not in full:
[web push on iOS](https://webkit.org/?p=13878),
[login redirects in installed apps](https://developer.apple.com/forums/thread/100407),
[separate storage for installed apps](https://bugs.webkit.org/show_bug.cgi?id=181849).
