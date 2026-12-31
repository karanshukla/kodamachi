/**
 * Identifiers that outlive the brand: `LEXICON_NSID` names records already in
 * users' PDSes, and `OAUTH_SCOPE` must match `client/public/client-metadata.json`
 * byte for byte. Derive nothing here from `brand.ts`. Tests use literals so a
 * rename fails them.
 *
 * @see [contracts.test.ts](../tests/contracts.test.ts): pins `OAUTH_SCOPE`
 * against the published client metadata.
 * @see [message-service.test.ts](../tests/message-service.test.ts): pins the
 * `at://` URIs built from `LEXICON_NSID`.
 */

export const LEXICON_NSID = "app.navyfragen.message";

/**
 * The user's own inbox space: read and write its questions, create it, and
 * update its member list to add the bot. One string grants both the record
 * actions (all of them, by default) and the two `manage` operations.
 */
export const INBOX_SPACE_SCOPE = "space:app.kodamachi.inbox?manage=create&manage=update";

export const OAUTH_SCOPE = [
  "atproto",
  "repo:app.bsky.feed.post",
  `repo:${LEXICON_NSID}`,
  "blob:image/*",
  "rpc:app.bsky.actor.getProfile?aud=*",
  "rpc:app.bsky.graph.getFollows?aud=*",
  INBOX_SPACE_SCOPE,
].join(" ");

/**
 * Stable machine codes for `{ error, message }` route responses (`errorBody`
 * in `./errors.ts`). `error` is never localized or reworded; `message` is
 * untranslated English for logs. An unmapped code on the client is a bug, so
 * `client/src/lib/contracts.ts` mirrors this as an exhaustive record.
 *
 * @see [contracts.test.ts](../tests/contracts.test.ts): pins this list
 * byte-for-byte against the client's mirror.
 * @see [error-codes.test.ts](../tests/error-codes.test.ts): pins that no
 * route response falls back to a bare prose `error` value.
 */
export const ERROR_CODES = [
  "NOT_AUTHENTICATED",
  "SESSION_EXPIRED",
  "ACCOUNT_SESSION_EXPIRED",
  "AGENT_INIT_FAILED",
  "INVALID_HANDLE",
  "INVALID_DID",
  "DID_REQUIRED",
  "RECIPIENT_DID_REQUIRED",
  "MESSAGE_TID_REQUIRED",
  "HANDLE_NOT_FOUND",
  "USER_NOT_FOUND",
  "PROFILE_NOT_FOUND",
  "MISSING_OAUTH_TOKEN",
  "INVALID_OAUTH_TOKEN",
  "SERVER_MISCONFIGURED",
  "LOGOUT_FAILED",
  "ACCOUNT_SWITCH_FAILED",
  "EXAMPLE_MESSAGES_FAILED",
  "MESSAGES_FETCH_FAILED",
  "PDS_SYNC_FAILED",
  "PROFILE_FETCH_FAILED",
  "USER_EXISTENCE_CHECK_FAILED",
  "FRIENDS_FETCH_FAILED",
  "BOT_FOLLOW_CHECK_FAILED",
  "PDS_RESOLVE_FAILED",
  "HANDLE_SEARCH_FAILED",
  "HANDLE_RESOLVE_FAILED",
  "SETTINGS_FETCH_FAILED",
  "SETTINGS_UPDATE_FAILED",
  "STATS_FETCH_FAILED",
  "PUSH_NOT_CONFIGURED",
  "PUSH_SUBSCRIBE_FAILED",
  "PUSH_UNSUBSCRIBE_FAILED",
  "INBOX_CLOSED",
  "MESSAGE_SEND_FAILED",
  "MESSAGE_NOT_FOUND",
  "MESSAGE_DELETE_FAILED",
  "RESPONSES_FETCH_FAILED",
  "RESPONSE_REMOVE_FAILED",
  "RESPONSE_PIN_FAILED",
  "BLUESKY_POST_FAILED",
  "ACCOUNT_DELETE_FAILED",
  "RENDER_QUESTION_NOT_IN_INBOX",
  "RENDER_START_FAILED",
  "LOGIN_INIT_FAILED",
  "E2E_LOGIN_UNAVAILABLE",
  "E2E_LOGIN_NO_DID",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
