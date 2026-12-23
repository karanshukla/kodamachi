import type { Agent } from "@atproto/api";
import type { Logger } from "pino";

import { errorMessage } from "../lib/errors";
import { listLegacyRecords, type LegacyRecordEntry } from "../lib/legacy-records";
import { shortenToQuestionRecord } from "../lib/question-length";
import { ids } from "../lexicon/lexicons";
import { validateRecord } from "../lexicon/types/app/navyfragen/message";
import type { DrainMarker } from "./inbox-drain-marker";
import type { InboxStore, Question } from "./inbox-store";

/**
 * @see [inbox-drain.test.ts](../tests/inbox-drain.test.ts) — "writes a full
 * batch in one call" and "splits one over a full batch into two calls".
 */
export const DRAIN_BATCH_SIZE = 100;

export interface DrainOutcome {
  backfilled: number;
  drained: number;
  dequeued: number;
  skipped: string[];
  deleteErrors: { rkey: string; error: string }[];
}

/**
 * Drops the recipient a legacy record names: anyone can write any record into
 * their own repo, so the draining user's space is the only recipient trusted.
 * @see [inbox-drain.test.ts](../tests/inbox-drain.test.ts) — "files a legacy
 * record under the draining user, whatever recipient it names".
 */
function asQuestion(record: LegacyRecordEntry): Question {
  return { tid: record.rkey, message: record.value.message, createdAt: record.value.createdAt };
}

function firstPerTid(questions: Question[]): Question[] {
  const seen = new Set<string>();
  return questions.filter((q) => !seen.has(q.tid) && seen.add(q.tid));
}

/**
 * Moves a user's inbox into `target` at login: the questions the bot queued
 * since their last login, the legacy records sync left in their PDS, and, on
 * their first drain only, their table rows. Originals are deleted only after
 * every write has landed, and `tid` is the key throughout, so a failed run is
 * safe to repeat on the next login. The user is marked drained once every write
 * has landed, which is what lets reads switch to the space. A table row too long
 * for the space is shortened there, because one rejected write fails every drain.
 * @see [inbox-drain.test.ts](../tests/inbox-drain.test.ts) — "marks the user
 * drained once the writes land", "does not mark the user drained when a write
 * fails", "backfills the table on the first drain only" and "shortens a table
 * row too long for the space instead of failing the drain".
 */
export class InboxDrain {
  constructor(
    private target: InboxStore,
    private table: InboxStore,
    private marker: DrainMarker,
    private logger: Logger,
    private queue?: InboxStore
  ) {}

  async run(userDid: string, agent: Agent): Promise<DrainOutcome> {
    const legacy = await listLegacyRecords(userDid, agent, this.logger);
    const valid = legacy.filter((r) => validateRecord(r.value).success);
    const skipped = legacy.filter((r) => !valid.includes(r)).map((r) => r.rkey);
    const fromTable = (await this.marker.isDrained(userDid)) ? [] : await this.table.list(userDid);
    const backfill = fromTable.map((q) => ({
      ...q,
      message: shortenToQuestionRecord(q.message),
    }));
    const queued = (await this.queue?.list(userDid)) ?? [];

    await this.writeInBatches(
      userDid,
      firstPerTid([...backfill, ...valid.map(asQuestion), ...queued])
    );
    await this.marker.markDrained(userDid);
    const deleteErrors = [
      ...(await this.deleteOriginals(valid, userDid, agent)),
      ...(await this.dequeue(queued, userDid)),
    ];

    this.logger.info(
      {
        did: userDid,
        backfilled: fromTable.length,
        drained: valid.length,
        dequeued: queued.length,
        skipped: skipped.length,
        deleteErrors: deleteErrors.length,
      },
      "Inbox drain completed"
    );
    return {
      backfilled: fromTable.length,
      drained: valid.length,
      dequeued: queued.length,
      skipped,
      deleteErrors,
    };
  }

  private async writeInBatches(userDid: string, questions: Question[]): Promise<void> {
    for (let i = 0; i < questions.length; i += DRAIN_BATCH_SIZE) {
      await this.target.putIgnoringDuplicates(userDid, questions.slice(i, i + DRAIN_BATCH_SIZE));
    }
  }

  private async dequeue(
    queued: Question[],
    userDid: string
  ): Promise<DrainOutcome["deleteErrors"]> {
    const errors: DrainOutcome["deleteErrors"] = [];
    for (const { tid } of queued) {
      try {
        await this.queue?.remove(userDid, tid);
      } catch (err) {
        errors.push({ rkey: tid, error: errorMessage(err) || "Unknown error during queue delete" });
      }
    }
    return errors;
  }

  private async deleteOriginals(
    records: LegacyRecordEntry[],
    userDid: string,
    agent: Agent
  ): Promise<DrainOutcome["deleteErrors"]> {
    const errors: DrainOutcome["deleteErrors"] = [];
    for (const { rkey } of records) {
      try {
        await agent.com.atproto.repo.deleteRecord({
          repo: userDid,
          collection: ids.AppNavyfragenMessage,
          rkey,
        });
      } catch (err) {
        errors.push({ rkey, error: errorMessage(err) || "Unknown error during PDS delete" });
      }
    }
    return errors;
  }
}
