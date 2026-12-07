import type { SpaceRefString } from "@atproto/lex-space";

import type { InboxSpaceDirectory } from "../../services/inbox-space-directory";

export const spaceOf = (did: string): SpaceRefString =>
  `at:space/${did as `did:${string}:${string}`}/app.kodamachi.inbox/inbox`;

export class MemoryInboxSpaceDirectory implements InboxSpaceDirectory {
  spaces = new Map<string, SpaceRefString>();

  async spaceFor(recipient: string): Promise<SpaceRefString | undefined> {
    return this.spaces.get(recipient);
  }

  async recordProvisioned(recipient: string, space: SpaceRefString): Promise<SpaceRefString> {
    if (!this.spaces.has(recipient)) this.spaces.set(recipient, space);
    return this.spaces.get(recipient)!;
  }
}
