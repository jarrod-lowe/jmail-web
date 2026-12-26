# Which systems it runs on

**Proposed on 2026-12-27, not yet decided by the owner.** On paper only: nothing here has been tried on a
device.

## The proposal

**One web app that installs on Android, iPhone and Mac, and also runs in a browser.** Add native wrappers
only if using it shows that something important is missing.

| Option | Extra work | Verdict |
| --- | --- | --- |
| **1. Installable web app (PWA)** | Small: phone and desktop layouts, and testing on each system | **Start here** |
| **2. The same app in native wrappers** (such as Capacitor for phones and Tauri for Mac) | Medium: signing, store accounts, releases | Later, if needed |
| **3. Flutter or React Native** | Large, and weakest on web and desktop | No |
| **4. A native app for each system** | Up to four UIs and four copies of the sync logic | No |

Why:

- **HTML email needs a browser engine.** Options 3 and 4 would still embed a web view for each message.
- **One person runs jmail,** for tens of users. Every extra app is more to release and patch.
- The concept already says web first, with native clients later.

## What it gives up

- **Background sync on iPhone.** The app catches up when it is opened, which core's `sync` is designed for.
- **iPhone integration:** no place in the share sheet, no home screen widgets, and it can't be the default
  mail app.
- **An easy install on iPhone.** It is "Add to Home Screen" by hand, and notifications need it.
- **Some native feel,** in gestures, long lists and text editing. Writing an email (0.3) is the riskiest.
- **Guaranteed storage on the device.** The system may clear it. The server holds the real copy.

## What wrappers would cost

- **Apple:** a yearly developer fee (US$99 when last known, to check), and either App Store review or
  TestFlight, whose builds expire after 90 days.
- **Android:** Google has announced a free hobbyist account for up to 20 devices. To check that it is live.
- **In jmail-core:** a wrapped app that carries its own files has a different origin, so the API would need
  CORS. Logging in would go through the system's browser, with its own return address in Cognito.

**Reasons to add them:** being the iPhone's default mail app, full offline use, or a failed
[device test](#the-device-test).

## Rules that keep the choice open

1. **Sync, storage and undo go in a TypeScript package with no UI code.**
2. **Login, storage, notifications and saving files each sit behind a small interface.**
3. **Phone and keyboard-driven desktop are designed together,** as different layouts.

## The device test

Before building the real app, put a small throwaway one, with invented mail, on an iPhone, an Android phone
and a Mac. It needs nothing from core except a test login.

| Try | Looking for |
| --- | --- |
| A list of 50,000 threads | Smooth scrolling, and a jump to any date |
| Badly made HTML email | Readable on a phone, and contained in its frame |
| A notification | Arrives with the app closed, and opens the right thread |
| A passkey login | Works in the installed app, and comes back to it |
| Writing a reply | Selecting, pasting and autocorrect behave |
| Leaving it unused for two weeks | Whether login and stored mail survive |

## Decisions for the owner

| | Suggestion |
| --- | --- |
| 1. Accept this proposal | Yes, if the device test passes |
| 2. Is being the iPhone's default mail app, or full offline use, a must? | If so, plan for wrappers from the start |
| 3. What works offline | Recent mail can be read, and simple actions wait to be sent. No offline search |
| 4. The toolkit | Choose it with the device test, by trying the list and the reply box |
| 5. The web address | Before anyone enrols. Installed apps and notifications belong to the app's address, and passkeys to the login page's |

## Sources

Read as search summaries on 2026-12-27, not in full:
[WebKit's storage policy](https://webkit.org/?p=14403),
[iOS support for installed web apps](https://firt.dev/notes/pwa-ios/),
[Android developer verification](https://developer.android.com/developer-verification/guides?hl=en),
[TestFlight](https://www.developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview).
