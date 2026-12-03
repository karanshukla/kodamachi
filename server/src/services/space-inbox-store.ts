import type { Agent } from "@atproto/lex-client";
import type { SpaceClient, SpaceRefString } from "@atproto/lex-space";

import type { InboxSpaceDirectory } from "./inbox-space-directory";
import type { InboxStore, Message, Question } from "./inbox-store";

/** What every space this server opens shares: DID resolution and its network policy. */
export type SpaceOptions = Omit<SpaceClient.OpenSpaceOptions, "agent">;

/** The questions in one account's repo inside one inbox space. */
export interface QuestionRepo {
  list(): Promise<Question[]>;
  /** Keyed on `tid`, so writing the same question twice leaves one copy. */
  put(question: Question): Promise<void>;
  delete(tid: string): Promise<void>;
  clear(): Promise<void>;
}

export type OpenQuestionRepo = (space: SpaceRefString, agent: Agent) => QuestionRepo;

/**
 * One repo inside each recipient's inbox space: the repo of whichever account
 * `agentFor` signs in as. Every space write lands in its author's own repo, so
 * the bot's queue and the recipient's own copy are two instances of this.
 *
 * A recipient with no space yet has nothing here, and writes for them are
 * dropped without signing in: the table is their inbox until they provision
 * one at login.
 * @see [space-inbox-store.test.ts](../tests/space-inbox-store.test.ts) —
 * "writes nothing for a recipient with no space" and "writes into the
 * recipient's space".
 */
export class SpaceRepoInboxStore implements InboxStore {
  constructor(
    private directory: InboxSpaceDirectory,
    private agentFor: (recipient: string) => Promise<Agent>,
    private openRepo: OpenQuestionRepo
  ) {}

  async list(recipient: string): Promise<Message[]> {
    const repo = await this.open(recipient);
    if (!repo) return [];
    return (await repo.list()).map((q) => ({ ...q, recipient }));
  }

  async find(recipient: string, tid: string): Promise<Message | undefined> {
    return (await this.list(recipient)).find((m) => m.tid === tid);
  }

  async putIgnoringDuplicates(recipient: string, questions: Question[]): Promise<void> {
    const repo = await this.open(recipient);
    if (!repo) return;
    for (const q of questions) await repo.put(q);
  }

  async remove(recipient: string, tid: string): Promise<void> {
    await (await this.open(recipient))?.delete(tid);
  }

  async clear(recipient: string): Promise<void> {
    await (await this.open(recipient))?.clear();
  }

  private async open(recipient: string): Promise<QuestionRepo | undefined> {
    const space = await this.directory.spaceFor(recipient);
    if (!space) return undefined;
    return this.openRepo(space, await this.agentFor(recipient));
  }
}

/**
 * A recipient's inbox space: questions the bot has queued plus those already
 * moved into the recipient's own repo. New questions go to the queue, because
 * askers are anonymous and the bot is the only writer they have.
 * @see [space-inbox-store.test.ts](../tests/space-inbox-store.test.ts) —
 * "lists a question in both repos once" and "removes a question from both repos".
 */
export class SpaceInboxStore implements InboxStore {
  constructor(
    private queue: InboxStore,
    private owned: InboxStore
  ) {}

  async list(recipient: string): Promise<Message[]> {
    const [owned, queued] = await Promise.all([
      this.owned.list(recipient),
      this.queue.list(recipient),
    ]);
    const seen = new Set(owned.map((m) => m.tid));
    return [...owned, ...queued.filter((m) => !seen.has(m.tid))].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  async find(recipient: string, tid: string): Promise<Message | undefined> {
    return (await this.owned.find(recipient, tid)) ?? (await this.queue.find(recipient, tid));
  }

  async putIgnoringDuplicates(recipient: string, questions: Question[]): Promise<void> {
    await this.queue.putIgnoringDuplicates(recipient, questions);
  }

  async remove(recipient: string, tid: string): Promise<void> {
    await this.queue.remove(recipient, tid);
    await this.owned.remove(recipient, tid);
  }

  async clear(recipient: string): Promise<void> {
    await this.queue.clear(recipient);
    await this.owned.clear(recipient);
  }
}
