import type { Generated, Kysely } from "kysely";

export type DatabaseSchema = {
  status: Status;
  auth_session: AuthSession;
  auth_state: AuthState;
  message: Message;
  user_profile: UserProfile;
  sessions: Sessions;
  user_settings: UserSettings;
  push_subscription: PushSubscription;
  inbox_drain: InboxDrainRow;
  inbox_space: InboxSpaceRow;
};

/** @deprecated Dropped by migration 004; the type remains only for `down()`. */
export type Status = {
  uri: string;
  authorDid: string;
  status: string;
  createdAt: string;
  indexedAt: string;
};

export type AuthSession = {
  key: string;
  session: AuthSessionJson;
};

export type AuthState = {
  key: string;
  state: AuthStateJson;
};

export type Message = {
  tid: string;
  message: string;
  createdAt: string;
  recipient: string;
};

export type UserProfile = {
  did: string;
  createdAt: string;
};

/** Boolean columns are read/written through `lib/db-boolean`, not directly. */
export type UserSettings = {
  did: string;
  /** Read only by the legacy record cleanup; dropped along with the `message` table. */
  pdsSyncEnabled: Generated<number>;
  imageTheme: string;
  inboxEnabled: number;
  profanityFilterEnabled: number;
  customPrompt: string | null;
  profileCardTheme: string | null;
  touchpointLocale: string | null;
  uiLocale: string | null;
  defaultClient: string | null;
  openProfilesInApp: number;
  atmosphereLinksEnabled: number;
  createdAt: string;
};

/** @deprecated Dropped by migration 004; the type remains only for `down()`. */
export type Sessions = {
  sid: string;
  sess: string;
  expire: string;
};

/** One row per (browser/device, account) pair — see `push_subscription_did_endpoint_unique`. */
export type PushSubscription = {
  id: Generated<number>;
  did: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: string;
};

/** One row per user whose inbox has been moved into their space. */
export type InboxDrainRow = {
  did: string;
  drainedAt: string;
};

/** One row per recipient whose inbox space exists, with the bot as a member. */
export type InboxSpaceRow = {
  did: string;
  space: string;
  provisionedAt: string;
};

type AuthStateJson = string;

type AuthSessionJson = string;

/** The two tables migration 005 touches, as they stood when it was written. */
export type Migration005Schema = {
  user_profile: { did: string; createdAt: string };
  user_settings: { did: string; createdAt: string };
};

export type Database = Kysely<DatabaseSchema>;
