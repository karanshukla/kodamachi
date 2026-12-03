import { Agent } from "@atproto/api";
import type { AccountAgent, DidString } from "@atproto/lex-client";
import type { Logger } from "pino";

import { type Database } from "../database/db";
import { INBOX_SPACE_SCOPE } from "../lib/contracts";
import { DualWriteInboxStore } from "./dual-write-inbox-store";
import { InboxDrain, type DrainOutcome } from "./inbox-drain";
import { KyselyDrainMarker } from "./inbox-drain-marker";
import { InboxSpaceProvisioner, type SpaceApi } from "./inbox-space-provisioner";
import { KyselyInboxSpaceDirectory } from "./inbox-space-directory";
import { KyselyInboxStore, type InboxStore } from "./inbox-store";
import { SpaceInboxStore, SpaceRepoInboxStore, type OpenQuestionRepo } from "./space-inbox-store";

/**
 * Whether a granted OAuth scope lets this app provision and fill the user's
 * inbox space. Matched on the space type, not the whole string, because a PDS
 * may normalise the parameters it grants. Users signed in before the scope
 * existed lack it until they sign in again, and stay on the table meanwhile.
 * @see [inbox-spaces.test.ts](../tests/inbox-spaces.test.ts) — "grants with
 * the inbox space scope", "grants it with its parameters reordered" and "does
 * not grant without it".
 */
export function grantsInboxSpace(scope: string): boolean {
  const spaceType = INBOX_SPACE_SCOPE.split("?")[0];
  return scope.split(" ").some((s) => s === spaceType || s.startsWith(`${spaceType}?`));
}

/**
 * One bot login shared by every request; a failed login is retried on next use
 * rather than cached.
 * @see [inbox-spaces.test.ts](../tests/inbox-spaces.test.ts) — "logs the bot in
 * once" and "retries a failed bot login".
 */
export class BotSession {
  private session?: Promise<AccountAgent>;

  constructor(private login: () => Promise<AccountAgent>) {}

  agent(): Promise<AccountAgent> {
    this.session ??= this.login().catch((err: unknown) => {
      this.session = undefined;
      throw err;
    });
    return this.session;
  }
}

/**
 * A recipient's restored OAuth session: an agent for their PDS that knows its
 * grant. `fetchHandler` takes any path so it serves both `@atproto/api`, for
 * the legacy records, and `@atproto/lex-client`, for the space.
 */
export interface RecipientSession {
  readonly did: DidString;
  fetchHandler(path: string, init: RequestInit): Promise<Response>;
  getTokenInfo(): Promise<{ scope: string }>;
}

export interface InboxSpacesDeps {
  restore(did: string): Promise<RecipientSession | null | undefined>;
  bot(): Promise<AccountAgent>;
  openRepo: OpenQuestionRepo;
  spaceApi: SpaceApi;
}

/** Everything the inbox-space migration needs, built once at boot. */
export interface InboxSpaces {
  store: InboxStore;
  /** Provisions the signed-in user's space and drains their inbox into it, if their grant allows. */
  signIn(did: string): Promise<DrainOutcome | undefined>;
}

/**
 * @see [inbox-spaces.test.ts](../tests/inbox-spaces.test.ts) — "provisions and
 * drains a user who granted the inbox space" and "leaves a user without the
 * grant on the table".
 */
export function createInboxSpaces(
  db: Database,
  logger: Logger,
  deps: InboxSpacesDeps
): InboxSpaces {
  const directory = new KyselyInboxSpaceDirectory(db);
  const marker = new KyselyDrainMarker(db);
  const table = new KyselyInboxStore(db);

  const restore = async (did: string): Promise<RecipientSession> => {
    const session = await deps.restore(did);
    if (!session) throw new Error(`No OAuth session for ${did}`);
    return session;
  };
  const queue = new SpaceRepoInboxStore(directory, deps.bot, deps.openRepo);
  const owned = new SpaceRepoInboxStore(directory, restore, deps.openRepo);
  const provisioner = new InboxSpaceProvisioner(
    directory,
    async () => (await deps.bot()).did,
    deps.spaceApi
  );
  const drain = new InboxDrain(owned, table, marker, logger, queue);

  return {
    store: new DualWriteInboxStore(table, new SpaceInboxStore(queue, owned), marker, logger),
    async signIn(did) {
      const session = await restore(did);
      const { scope } = await session.getTokenInfo();
      if (!grantsInboxSpace(scope)) return undefined;
      await provisioner.ensure(did, session);
      return await drain.run(did, new Agent(session));
    },
  };
}
