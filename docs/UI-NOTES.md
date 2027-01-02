# UI notes

Ideas for `jmail-web`, moved here from jmail-core on 2026-12-29. **They are this one UI's choices, and not rules.** Core
says [what it stores, takes and gives](https://github.com/jarrod-lowe/jmail-core/blob/main/docs/design/architecture/CLIENT-NEEDS.md),
and any other client may do all of this differently. Nothing here is decided unless it says so. The
[mock-up](../mockups/three-stages/index.html) shows more.

## Core doesn't stop these, so the UI is the only warning

- **A rule that puts mail in Trash or Spam:** before saving, say that what it matches will be deleted, and when, and show
  the matches. In the rules list, show how many threads each has put there that aren't deleted yet.
- **Turning "Emptying" on, or applying "Keep for 30 days" with a lower number to mail already there:** say how many
  threads would go, and when, and ask. A changed number is otherwise only for what moves from then on, so say that too.
- **Setting a timer in a rule:** say beside it that moving the thread cancels it.
- **Deleting for good, or saving a rule that does:** ask for a recent login first. Core leaves this to the client.
- **A rule that deletes for good:** add "Stop here" after it, which can be removed. If it is below "Its time" and goes by
  place, say that it may delete a thread as soon as it is moved there.
- **A rule that moves mail to Archive, Trash or Spam:** core moves the whole thread, whatever else is in it. Start such a
  rule with two exceptions, for something else unread and for a next step to do, and let them be removed.
- **A rule that puts mail in a thread without checking who sent it:** say that anyone could get mail into that thread.
- **Work on old mail that costs money,** such as summaries or plugin runs: give the count and the cost, and start only on
  a yes.
- **Deleting a label:** say which rules will stop.
- **A rule that uses the claimed sender** for anything but blocking, or keeping text from the AI: warn that it can be
  forged.
- **A sender who isn't verified:** always show it, and flag a sender who is new to the thread.
- **A link from a notification:** show which site it goes to. Make no links from text that a rule filled in from a
  message, and show which parts came from it.
- **Private messages:** give them a different look from what is sent, with different words on the button, and never
  put one in a reply as a source.
- **HTML mail:** draw it in a frame that never allows scripts, with a policy that blocks remote loads.
  [Decided](ARCHITECTURE.md#showing-an-email).
- **Logging out:** wipe what is on the device.

## Turning a starting rule off, deleting it or moving it down

**Superseded on 2027-01-01** (the owner): the page of the rules [warns of none of this](PLAN.md#web-10-your-rules), and says
only when core doesn't run a rule.

| Rule | Say |
| --- | --- |
| Suspect mail | "Forged mail will be among your real mail, and AI will summarise it" |
| Blocked senders | "Mail from people you blocked will arrive like any other" |
| Spam check | "Spam will be among your real mail, and may join a real conversation" |
| Replies to you | "Another rule may take an answer out of its conversation" |
| Join | "Replies won't be kept with the conversation they answer" |
| Answers | "If somebody answers in a thread you put aside, it will stay there. You won't be told" |
| Back again | "New mail in an archived thread will stay in the archive. You won't be told" |
| Summarise | "New mail will have no AI summary" |
| Notify | "Nothing new will reach your phone" |
| Blocked people | "You can write to someone you blocked without being asked" |
| Its time | "Threads you put off won't come back by themselves, and your rules that archive or delete later will do nothing", and how many are waiting |
| Notify when it's back | "You won't be told when a thread comes back" |
| Emptying, or Keep for 30 days | "Trash and spam will be kept until you delete them" |

**Warn of an order that does harm as well:** a rule that joins above "Blocked senders" or "Spam check"; a `stop` above
"Back again"; a rule that moves, below "Notify" or "Keep for 30 days"; a rule that acts on a thread, above every rule
that chooses one; a rule above "Its time" that sets a timer with somewhere to go and has no `stop`; and a `stop` above a
rule that says "no summary".

## Making a rule

**Mostly superseded** by what was agreed for [Web 12](PLAN.md#web-12-make-and-change-a-rule) on 2027-01-02 (the owner). The app
shows the steps of a rule as they are, and hides none, so "Add the `run` steps without showing them" no longer holds. There are no
warnings, only core's explanations, so neither do the points here that say what a rule could do. "Start from a message" holds.

- Start from a message, show the details it really has, and let the user pick which matter. Pick nothing for them.
- Keep the form to "if this, do that". Add the `run` steps without showing them.
- Offer "except…" on a wide rule, using `containsNot`. For a contact, use the comparison that is safe when contacts can't
  be read.
- For mail sent to one picked thread, offer to archive it too, and a summary of the user's own.
- Say what "archive the whole thread" does.
- Don't describe "no summary" as keeping mail from AI. Search still uses it.
- Leave out plugins that are off. Show a summariser's cost, model and Region.
- Show core's own rules below the list, apart from it. Mark a rule whose modules keep failing.
- For a wrong kind of sender, offer to make a rule.

## When starting rules change

- Changed: "Use the new one" or "Keep mine", with both shown if the user edited theirs. New: "Add it" or "No thanks", each
  on its own. A deleted one isn't offered again, but can be put back.
- One with `security: true`: say what could happen, above every list of mail, until the user chooses.

## Sending

- Show each hold's text with "Go back" and, if all of them allow it, "Send anyway".
- Show "Not sent" on a held draft on every device, and above every list of mail, until the user opens it or goes back.
- Offline, say "Waiting to send". Never send with `sendAnyway` unless the user has seen the hold.
- Undo throwing away a draft by holding the call back for a few seconds.

## Threads and places

- Show that a rule moved, labelled or added something, and which rule. Show why a thread came back.
- A move takes effect at once, on every screen. Testers took a move that waited for a second button to be finished already.
- Sweep shows threads not left for later first, then the rest, longest left first.
- Ask "Still want this?" only long after the last yes.
- The card shows the newest open message, and how many more there are.
- Treat a friend, a shop and a build server differently, and fold together notifications about the same thing. Treat an
  unknown sender as a person, so nothing personal is folded away.
- A new thread of the user's can show in Now at once, if that starting rule is on and unedited. Sync corrects it.
- Fixed places keep the buttons the same everywhere. That is a reason against places of the user's own.
- A label from core that this UI doesn't know: show it by its words and icon, under Everything if its tab is unknown.

## Contacts, search and unsubscribing

- On taking "Blocked" off somebody, say that they are still a contact. [Agreed](PLAN.md#web-23-contacts-and-blocking), but without
  "and so skip the spam check", as that is up to the rules (the owner, 2027-01-02).
- When a search by meaning stopped early, offer "search further back".
- Unsubscribe only when the user taps. If the one-click way isn't there, show the link.

## Notifications

- When they are turned on, ask what they should say: the sender and subject, or only "New message".
- Say then that they pass through Apple, Google or Mozilla, outside Australia, who see when one is sent but not what it
  says.
