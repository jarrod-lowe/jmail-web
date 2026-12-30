# Attack emails

Emails that attack the reader, as an attacker writes them. They haven't been made safe by `jmail-email`, so only the
[frame](../../docs/ARCHITECTURE.md#showing-an-email) stands in their way. All of it is invented, and nothing leaves this
computer.

```sh
rdk-managed/pipeline/typescript.sh build web
node tools/attack-emails/run.cjs
```

It needs Playwright with its Chromium, and `openssl`. The pipeline doesn't run it. It shows each email twice in the built
app: with the defences off, to prove that a working attack is seen, and then as it is. It fails if one does anything then.
