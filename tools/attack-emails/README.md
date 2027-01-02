# Attack emails

Emails that attack the reader, as an attacker writes them. They haven't been made safe by `jmail-email`, so only the
[frame](../../docs/ARCHITECTURE.md#showing-an-email) stands in their way. All of it is invented, and nothing leaves this
computer.

```sh
rdk-managed/pipeline/typescript.sh build web
node tools/attack-emails/run.cjs
node tools/attack-emails/pictures.cjs
node tools/attack-emails/keys.cjs
```

They need Playwright with its Chromium, and `openssl`. The pipeline doesn't run them.

**`run.cjs`** shows each email in the built app, in each state that its frame can have: with no pictures, with those that came
with it, and with all of them, after "Show pictures". It does so twice: with the defences off, to prove that a working attack
is seen, and then as it is. It fails if one does anything then. In the last state an email may ask for pictures, and for
nothing else, and the request may not say where it comes from.

**`pictures.cjs`** proves what the user sees, with a made-up newsletter: which pictures show and when, that a PDF opens in a
tab of its own, and that another file is saved while the app stays. Give it a folder, and it puts screenshots there.

**`keys.cjs`** has no attacks. It proves that the [keyboard shortcuts](../../docs/PLAN.md#web-16-keyboard-shortcuts) work in a
real browser, also after a click in an email, and with "Block". Give it a folder, and it puts pictures of the list of shortcuts there.
