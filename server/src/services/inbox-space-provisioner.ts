import type { Agent } from "@atproto/lex-client";
import type { SpaceRefString } from "@atproto/lex-space";

import type { InboxSpaceDirectory } from "./inbox-space-directory";

/**
 * Gives a recipient an inbox space they own, with the bot as its one member:
 * write so its queue counts as part of the space, no read because the bot only
 * ever reads its own repo. Reuses a space the recipient already has, so a
 * provisioning that failed after `createSpace` completes on the next login.
 * @see [inbox-space-provisioner.test.ts](../tests/inbox-space-provisioner.test.ts) —
 * "creates a space and adds the bot" and "reuses an existing space".
 */
export class InboxSpaceProvisioner {
  constructor(
    private directory: InboxSpaceDirectory,
    private botDid: () => Promise<string>,
    private spaces: SpaceApi
  ) {}

  async ensure(recipient: string, agent: Agent): Promise<SpaceRefString> {
    const known = await this.directory.spaceFor(recipient);
    if (known) return known;
    const space =
      (await this.spaces.findExisting(agent, recipient)) ?? (await this.spaces.create(agent));
    await this.spaces.addWriter(agent, space, await this.botDid());
    await this.directory.recordProvisioned(recipient, space);
    return space;
  }
}

/** The space host calls `ensure` makes, kept behind a seam so tests need no PDS. */
export interface SpaceApi {
  findExisting(agent: Agent, recipient: string): Promise<SpaceRefString | undefined>;
  create(agent: Agent): Promise<SpaceRefString>;
  addWriter(agent: Agent, space: SpaceRefString, did: string): Promise<void>;
}
