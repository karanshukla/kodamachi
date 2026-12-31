import type { Agent } from "@atproto/lex-client";
import type { SpaceRefString } from "@atproto/lex-space";

import type { InboxSpaceDirectory } from "./inbox-space-directory";

/** A question its recipient answered, copied so it outlives the question in the inbox. */
export interface Answer {
  /** The answering post's own record key, so recording a post twice leaves one copy. */
  rkey: string;
  question: string;
  answer: string;
  post: string;
  createdAt: string;
  pinned?: boolean;
}

/** The answers in one account's repo inside one inbox space. */
export interface AnswerRepo {
  list(): Promise<Answer[]>;
  put(answer: Answer): Promise<void>;
  delete(rkey: string): Promise<void>;
}

export type OpenAnswerRepo = (space: SpaceRefString, agent: Agent) => AnswerRepo;

/**
 * What a user has answered, held only in their own repo in their inbox space.
 * There is no table behind it: a user with no space has no history.
 * @see [answer-history.test.ts](../tests/answer-history.test.ts) — "records
 * nothing for a user with no space" and "reports no history for a user with no
 * space".
 */
export class AnswerHistory {
  constructor(
    private directory: InboxSpaceDirectory,
    private agentFor: (did: string) => Promise<Agent>,
    private openRepo: OpenAnswerRepo
  ) {}

  /** Pinned first, then newest first, or `undefined` for a user with no space to hold any. */
  async list(did: string): Promise<Answer[] | undefined> {
    const answers = await (await this.open(did))?.list();
    return answers?.sort(
      (a, b) =>
        Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
        b.createdAt.localeCompare(a.createdAt)
    );
  }

  async record(did: string, answer: Omit<Answer, "rkey" | "pinned">): Promise<void> {
    const rkey = answer.post.slice(answer.post.lastIndexOf("/") + 1);
    await (await this.open(did))?.put({ ...answer, rkey });
  }

  async setPinned(did: string, rkey: string, pinned: boolean): Promise<void> {
    const repo = await this.open(did);
    const answer = (await repo?.list())?.find((a) => a.rkey === rkey);
    if (!repo || !answer) throw new Error(`No answer ${rkey} for ${did}`);
    await repo.put({ ...answer, pinned });
  }

  async remove(did: string, rkey: string): Promise<void> {
    await (await this.open(did))?.delete(rkey);
  }

  private async open(did: string): Promise<AnswerRepo | undefined> {
    const space = await this.directory.spaceFor(did);
    if (!space) return undefined;
    return this.openRepo(space, await this.agentFor(did));
  }
}
