# Inbox spaces: what is built, and what turning it on takes

Moves anonymous questions out of the `message` table and into atproto spaces
(proposal [0016](https://github.com/bluesky-social/proposals/tree/main/0016-permissioned-data),
reference PDS in [atproto#6031](https://github.com/bluesky-social/atproto/pull/6031),
merged 2026-11-30, public beta since 2026-12-01). Checked against the stable packages
on `latest`: `@atproto/pds` 0.6.2, `@atproto/lex-space` 0.1.0.

## How it works

Each recipient owns one space, `at:space/{recipientDid}/app.kodamachi.inbox/inbox`,
governed by `com.atproto.memberspace.policy` with the bot as its one member (write,
no read). Every space write lands in its author's own repo, so a recipient's inbox is
two repos: the bot's queue and the recipient's own.

- **Asking.** Askers are anonymous, so the bot writes each question into its own repo
  in the recipient's space. Writes go to the `message` table too (dual-write, the
  rollback path during the bake). A recipient with no space yet gets the table only.
- **Signing in.** The client calls `/messages/sync` when a signed-in user opens the app. For a user whose
  grant includes `space:app.kodamachi.inbox`, it provisions their space (reusing one
  that exists), adds the bot, then drains: the bot's queue, legacy
  `app.navyfragen.message` records, and on the first drain only, their table rows, all
  into the recipient's own repo. Originals are deleted once every write has landed. A user
  without the grant, or whose PDS cannot host the space, stays on the table: their legacy
  `app.navyfragen.message` records are imported into it and then deleted from the PDS.
  PDS sync, which copied questions to those public records, is gone; the
  `repo:app.navyfragen.message` scope stays so these deletes keep working.
- **Reading.** Before the first drain, reads come from the table. After it, from the
  space: the recipient's repo plus whatever the bot queued since, each read with its
  own session, so no space credential is needed.
- **Deleting.** A question is removed from both repos and the table.
- **Answering.** Once the post is up, the question, the answer and the post's URI go into
  the recipient's own repo as `app.kodamachi.inbox.answer`, keyed by the post's rkey. The
  Responses page reads and removes them there, and nothing about them reaches our database.
  The write is best effort, since the post is already public by then. A user with no space
  gets no history, and answers from before this shipped are not backfilled. "Delete my
  data" clears the whole repo, answers included.

## Code

| Piece                                          | File                                                 |
| ---------------------------------------------- | ---------------------------------------------------- |
| Space type, question and answer lexicons       | `server/lexicons/space/`                             |
| Generated `l.space()` schemas                  | `server/src/space-lexicon/` (`bun run lexgen:space`) |
| One repo in a space; the two-repo inbox        | `server/src/services/space-inbox-store.ts`           |
| Create the space, add the bot                  | `server/src/services/inbox-space-provisioner.ts`     |
| Who has a space (`inbox_space`, migration 016) | `server/src/services/inbox-space-directory.ts`       |
| The drain                                      | `server/src/services/inbox-drain.ts`                 |
| The answered questions                         | `server/src/services/answer-history.ts`              |
| Wiring, scope check, bot login                 | `server/src/services/inbox-spaces.ts`                |
| Every `@atproto/lex-space` call                | `server/src/services/lex-space-adapters.ts`          |

The space lexicons sit in their own directory because `bun run lexgen`
(`@atproto/lex-cli`) throws on a `space` def. `lexgen:space` runs `ts-lex build` from
`@atproto/lex`, fetched on demand: installing it would replace lex-cli's `lex` binary.

## Turning it on

1. **Pick the bot account.** A fresh account on bsky.social or a self-hosted PDS has
   its KEM key published at creation. An existing account works once its DID document
   has an `#atproto_kem` verification method; until then its key is queued behind the
   fleet-wide rollout (`spacesMigration` in a host's `/xrpc/_health`, about 27% of keys
   published on the hosts checked 2026-12-07).
2. **Set `SPACES_BOT_IDENTIFIER` and `SPACES_BOT_PASSWORD`** (and `SPACES_BOT_SERVICE`
   if not bsky.social) on both server services. The full account password: space
   methods refuse app passwords. Unset, spaces stay off and nothing changes.
3. **Deploy the client metadata.** `client-metadata.json` gains the scope, so users
   are asked for it at their next sign-in. Signing in is what publishes a Bluesky
   user's KEM key ahead of the rollout. Until they sign in again, users stay on the
   table.
4. **Publish the lexicons, before step 3.** A PDS that supports spaces resolves the
   space type before it grants the scope, and refuses with `invalid_scope` ("Unable to
   retrieve space declarations") if it cannot, which blocks sign-in for those users.
   `bun run publish-lexicons` in `server/` publishes the question and answer records, then the
   space type, and prints the DNS TXT records to set: `_lexicon.kodamachi.app` and
   `_lexicon.inbox.kodamachi.app`, each `"did=<authority DID>"`, next to the existing
   `_lexicon.navyfragen.app`.

**Adding a collection to the space type** needs the lexicons published again before the
code that writes it is deployed. The scope stays `space:app.kodamachi.inbox`: the PDS
expands it from the published space type when it issues or refreshes a token, so nobody has
to sign in again. Until a user's token refreshes, writes to the new collection are refused.

## Settled in #228

The bot is the sole writer because every write lands in its author's own repo on
their own PDS, and askers have no account. The recipient owns the space, so the
member list and the data outlive kodamachi. The `message` table is the landing zone
for recipients without a space, and the rollback path for everyone during the bake,
until an announced cutoff.

## Open

- **Legacy records are not dual-written.** The first drain moves legacy PDS records
  into the space only. A user whose records never reached the table through the old
  sync would lose them on a rollback to the table.
- **A bot outage blocks asks to provisioned recipients.** Dual-writes need both halves
  to succeed, so a failed bot write fails the ask.
- **Users who never sign in again** keep their inbox in the table until the cutoff.
  Moving them needs their session, which only a sign-in brings. A completeness check
  (table rows with no `inbox_drain` marker) would put a number on the cutoff
  announcement.
- **The daily DM cron reads the `message` table.** "Daily Notifications via DM" (Railway
  only, not in this repo) counts each follower's `message` rows from the last 24 hours
  and DMs them if there are any. It keeps working while the table is dual-written and
  goes silent, with no error, when the table is retired. The plan is for it to read the
  bot's own repo in each recipient's space instead of a central table, so:
  - It needs the bot's full-password session (app passwords cannot reach spaces), so the
    cron stops using the app password and shares `SPACES_BOT_PASSWORD`. Sending the DM
    works with either.
  - The bot can read only its own queue. A sign-in drains the queue into the recipient's
    repo, so the cron sees questions asked since the recipient last signed in, which is
    what a "you have new messages" DM wants.
  - A recipient with no space has no queue, so they get no DM until they sign in again.
  - It reads `user_profile` for the recipient list, so that needs another source too
    once the central database is gone.
- **`allowedApps`** on the memberspace policy: unset, so any app the recipient grants
  can read their inbox. Setting it needs a client attestation on reads.
- **Bot write ceiling.** Space writes have their own budget, separate from public
  repo writes: 5,000 points an hour and 35,000 a day at 3 per create, so roughly 1,666
  questions an hour and 11,666 a day across all users, unless the bot's PDS is
  self-hosted. Each recipient's host also takes at most 1,500 `notifyRepoUpdate` calls
  an hour (10,000 a day) from the bot; past that the bot's host retries, so delivery
  slows rather than drops.

## Upstream, as of the public beta

- Space URIs are `at:space/{spaceDid}/{spaceType}/{skey}[/{authorDid}/{collection}/{rkey}]`.
- Space methods refuse app-password sessions, privileged ones included.
- Space commits are not signed; repo hosts MAC each commit or record they serve, so
  leaked space data carries no proof of authorship. Spaces are access control, not
  encryption: PDSes and authorized apps can read the data.
- A PDS that predates spaces passes `space:` scopes through without rejecting the
  authorization, so requesting the scope does not break sign-in for its users.
- `SpaceReader` and `SpaceClient` use the `safeFetch` they are given for hosts other than
  the user's PDS, and throw without one. Ours is the patched `createSafeFetch` (#286),
  with XRPC's redirect mode forced to `error` in place of `follow`, the lex-rpc default.
