# Working rules

Start with [README.md](README.md) for what this is, its status, and what belongs here or in jmail-core.

## Privacy

- **This repo is public.** Never commit personal mail or anything that could identify it, profile or SSO
  names, email addresses or credentials.
- **AWS account IDs may appear only where rdk puts them.** Don't write them anywhere else.
- **Never read personal mail into a conversation.** Screenshots, tests and demos use invented mail only.

## AWS

- **Get the owner's explicit approval before anything that writes or spends.** Reading status is fine.
- **AWS names are the ones rdk makes:** `jmail-web-<env>-<name>`.

## Design

- **Talk only to core's `/v1` API.** Never use another repo's storage directly.
- **Cognito does the login.** Don't write login pages.

## Changes

- **Write tests first.**
- **Changes go through a pull request.** Reply to every review comment, and fix it or explain why not. The
  owner merges.
- When a decision changes, update the document that states it, and mark older ones as superseded.
