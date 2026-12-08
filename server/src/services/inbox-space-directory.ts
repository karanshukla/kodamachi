import type { SpaceRefString } from "@atproto/lex-space";

import { type Database } from "../database/db";

/** Which recipients have an inbox space, and where it is. */
export interface InboxSpaceDirectory {
  spaceFor(recipient: string): Promise<SpaceRefString | undefined>;
  /**
   * Records the recipient's space unless one is already recorded, and returns the
   * one that stands, so two sign-ins racing to provision agree on a single space.
   */
  recordProvisioned(recipient: string, space: SpaceRefString): Promise<SpaceRefString>;
}

export class KyselyInboxSpaceDirectory implements InboxSpaceDirectory {
  constructor(private db: Database) {}

  async spaceFor(recipient: string): Promise<SpaceRefString | undefined> {
    const row = await this.db
      .selectFrom("inbox_space")
      .select("space")
      .where("did", "=", recipient)
      .executeTakeFirst();
    // Only `recordProvisioned` writes this column, and only with a space ref.
    return row?.space as SpaceRefString | undefined;
  }

  async recordProvisioned(recipient: string, space: SpaceRefString): Promise<SpaceRefString> {
    await this.db
      .insertInto("inbox_space")
      .values({ did: recipient, space, provisionedAt: new Date().toISOString() })
      .onConflict((oc) => oc.column("did").doNothing())
      .execute();
    return (await this.spaceFor(recipient)) ?? space;
  }
}
