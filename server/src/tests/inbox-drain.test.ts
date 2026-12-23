import assert from "node:assert";
import { test, describe, beforeEach, mock } from "bun:test";

import { type Agent } from "@atproto/api";
import type { DatetimeString } from "@atproto/lex-schema";
import { type Logger } from "pino";

import * as question from "../space-lexicon/app/kodamachi/inbox/question";
import { DRAIN_BATCH_SIZE, InboxDrain } from "../services/inbox-drain";
import { MemoryDrainMarker } from "./helpers/memory-drain-marker";
import { MemoryInboxStore } from "./helpers/memory-inbox-store";

const ALICE = "did:plc:alice";
const BOB = "did:plc:bob";

interface LegacyFixture {
  rkey: string;
  value: Record<string, unknown>;
}

const legacy = (rkey: string, value: Record<string, unknown> = {}): LegacyFixture => ({
  rkey,
  value: {
    $type: "app.navyfragen.message",
    message: `question ${rkey}`,
    createdAt: "2026-09-01T00:00:00.000Z",
    recipient: ALICE,
    ...value,
  },
});

const legacyBatch = (count: number) => Array.from({ length: count }, (_, i) => legacy(`anon-${i}`));

function fakeAgent(records: LegacyFixture[]) {
  const deleteRecord = mock(async (_args: { rkey: string }) => ({}));
  const agent = {
    com: {
      atproto: {
        repo: {
          listRecords: mock(async () => ({
            success: true,
            data: {
              records: records.map((r) => ({
                uri: `at://${ALICE}/app.navyfragen.message/${r.rkey}`,
                value: r.value,
              })),
              cursor: undefined,
            },
          })),
          deleteRecord,
        },
      },
    },
  };
  const deleted = () => deleteRecord.mock.calls.map(([args]) => args.rkey);
  return { agent: agent as unknown as Agent, deleteRecord, deleted };
}

describe("InboxDrain", () => {
  let target: MemoryInboxStore;
  let table: MemoryInboxStore;
  let drain: InboxDrain;
  let marker: MemoryDrainMarker;

  beforeEach(() => {
    target = new MemoryInboxStore();
    table = new MemoryInboxStore();
    const logger = {
      info: mock(() => {}),
      warn: mock(() => {}),
      error: mock(() => {}),
      debug: mock(() => {}),
    } as unknown as Logger;
    marker = new MemoryDrainMarker();
    drain = new InboxDrain(target, table, marker, logger);
  });

  test("moves legacy records into the target and deletes the originals", async () => {
    const { agent, deleted } = fakeAgent([legacy("anon-1"), legacy("anon-2")]);

    const outcome = await drain.run(ALICE, agent);

    assert.deepStrictEqual(target.tids(ALICE), ["anon-1", "anon-2"]);
    assert.deepStrictEqual(deleted(), ["anon-1", "anon-2"]);
    assert.strictEqual(outcome.drained, 2);
  });

  test("files a legacy record under the draining user, whatever recipient it names", async () => {
    const { agent } = fakeAgent([legacy("anon-1", { recipient: BOB })]);

    await drain.run(ALICE, agent);

    assert.deepStrictEqual(target.tids(ALICE), ["anon-1"]);
    assert.deepStrictEqual(target.tids(BOB), []);
  });

  test("leaves a record that fails the lexicon in the PDS", async () => {
    const { agent, deleted } = fakeAgent([
      legacy("anon-1"),
      legacy("anon-long", { message: "x".repeat(501) }),
    ]);

    const outcome = await drain.run(ALICE, agent);

    assert.deepStrictEqual(outcome.skipped, ["anon-long"]);
    assert.ok(!target.tids(ALICE).includes("anon-long"));
    assert.deepStrictEqual(deleted(), ["anon-1"]);
  });

  test("copies the user's table rows into the target", async () => {
    table.seed(ALICE, {
      tid: "anon-t",
      message: "from the table",
      createdAt: "2026-09-01T00:00:00.000Z",
    });
    const { agent } = fakeAgent([]);

    const outcome = await drain.run(ALICE, agent);

    assert.ok(target.tids(ALICE).includes("anon-t"));
    assert.strictEqual(outcome.backfilled, 1);
  });

  test("shortens a table row too long for the space instead of failing the drain", async () => {
    const put = target.putIgnoringDuplicates.bind(target);
    target.putIgnoringDuplicates = async (recipient, questions) => {
      for (const { message, createdAt } of questions) {
        question.$validate(question.$build({ message, createdAt: createdAt as DatetimeString }));
      }
      await put(recipient, questions);
    };
    const createdAt = "2026-09-01T00:00:00.000Z";
    // 170 characters, but 510 bytes: the lexicon counts bytes.
    table.seed(ALICE, { tid: "anon-long", message: "質".repeat(170), createdAt });
    table.seed(ALICE, { tid: "anon-short", message: "hi", createdAt });

    await drain.run(ALICE, fakeAgent([]).agent);

    assert.strictEqual((await target.find(ALICE, "anon-long"))?.message, `${"質".repeat(165)}…`);
    assert.strictEqual((await target.find(ALICE, "anon-short"))?.message, "hi");
    assert.ok(await marker.isDrained(ALICE));
  });

  test("writes a question held in both the table and the PDS once, as the table has it", async () => {
    table.seed(ALICE, {
      tid: "anon-1",
      message: "table copy",
      createdAt: "2026-09-01T00:00:00.000Z",
    });
    const { agent } = fakeAgent([legacy("anon-1")]);

    await drain.run(ALICE, agent);

    const written = target.putCalls.flatMap((call) => call.questions);
    assert.deepStrictEqual(
      written.map((m) => [m.tid, m.message]),
      [["anon-1", "table copy"]]
    );
  });

  test("marks the user drained once the writes land", async () => {
    const { agent } = fakeAgent([legacy("anon-1")]);

    await drain.run(ALICE, agent);

    assert.ok(await marker.isDrained(ALICE));
  });

  test("does not mark the user drained when a write fails", async () => {
    target.failing = true;
    const { agent } = fakeAgent([legacy("anon-1")]);

    await assert.rejects(() => drain.run(ALICE, agent));

    assert.ok(!(await marker.isDrained(ALICE)));
  });

  test("deletes nothing when a write to the target fails", async () => {
    target.failing = true;
    const { agent, deleteRecord } = fakeAgent([legacy("anon-1")]);

    await assert.rejects(() => drain.run(ALICE, agent));

    assert.strictEqual(deleteRecord.mock.calls.length, 0);
  });

  test("reports a failed delete, and a re-run deletes what is left", async () => {
    const records = [legacy("anon-1"), legacy("anon-2")];
    const first = fakeAgent(records);
    first.deleteRecord.mockImplementationOnce(async () => {
      throw new Error("PDS down");
    });

    const firstOutcome = await drain.run(ALICE, first.agent);
    assert.deepStrictEqual(
      firstOutcome.deleteErrors.map((e) => e.rkey),
      ["anon-1"]
    );

    const retry = fakeAgent([records[0]]);
    const retryOutcome = await drain.run(ALICE, retry.agent);

    assert.deepStrictEqual(retryOutcome.deleteErrors, []);
    assert.deepStrictEqual(retry.deleted(), ["anon-1"]);
    assert.strictEqual(target.size, 2);
  });

  describe("batching", () => {
    test("writes a full batch in one call", async () => {
      const { agent } = fakeAgent(legacyBatch(DRAIN_BATCH_SIZE));

      await drain.run(ALICE, agent);

      assert.strictEqual(target.putCalls.length, 1);
    });

    test("splits one over a full batch into two calls", async () => {
      const { agent } = fakeAgent(legacyBatch(DRAIN_BATCH_SIZE + 1));

      await drain.run(ALICE, agent);

      assert.deepStrictEqual(
        target.putCalls.map((call) => call.questions.length),
        [DRAIN_BATCH_SIZE, 1]
      );
    });
  });

  describe("the bot's queue", () => {
    let queue: MemoryInboxStore;
    let queued: InboxDrain;

    const question = (tid: string) => ({
      tid,
      message: `queued ${tid}`,
      createdAt: "2026-12-01T00:00:00.000Z",
    });

    beforeEach(() => {
      queue = new MemoryInboxStore();
      const logger = { info: mock(() => {}) } as unknown as Logger;
      queued = new InboxDrain(target, table, marker, logger, queue);
    });

    test("moves queued questions into the target and dequeues them", async () => {
      queue.seed(ALICE, question("q1"));
      queue.seed(ALICE, question("q2"));

      const outcome = await queued.run(ALICE, fakeAgent([]).agent);

      assert.deepStrictEqual(target.tids(ALICE).sort(), ["q1", "q2"]);
      assert.deepStrictEqual(queue.tids(ALICE), []);
      assert.strictEqual(outcome.dequeued, 2);
    });

    test("keeps queued questions when a write to the target fails", async () => {
      queue.seed(ALICE, question("q1"));
      target.failing = true;

      await assert.rejects(() => queued.run(ALICE, fakeAgent([]).agent));

      assert.deepStrictEqual(queue.tids(ALICE), ["q1"]);
    });

    test("reports a failed dequeue and leaves the question for the next run", async () => {
      queue.seed(ALICE, question("q1"));
      const remove = queue.remove.bind(queue);
      queue.remove = mock(async () => {
        throw new Error("bot PDS down");
      });

      const outcome = await queued.run(ALICE, fakeAgent([]).agent);
      assert.deepStrictEqual(
        outcome.deleteErrors.map((e) => e.rkey),
        ["q1"]
      );

      queue.remove = remove;
      await queued.run(ALICE, fakeAgent([]).agent);
      assert.deepStrictEqual(queue.tids(ALICE), []);
    });
  });

  describe("backfills the table on the first drain only", () => {
    const row = (tid: string) => ({ tid, message: tid, createdAt: "2026-12-01T00:00:00.000Z" });

    test("copies table rows on the first drain", async () => {
      table.seed(ALICE, row("t1"));

      const outcome = await drain.run(ALICE, fakeAgent([]).agent);

      assert.strictEqual(outcome.backfilled, 1);
      assert.deepStrictEqual(target.tids(ALICE), ["t1"]);
    });

    test("leaves table rows alone once the user is drained", async () => {
      await drain.run(ALICE, fakeAgent([]).agent);
      table.seed(ALICE, row("t2"));

      const outcome = await drain.run(ALICE, fakeAgent([]).agent);

      assert.strictEqual(outcome.backfilled, 0);
      assert.deepStrictEqual(target.tids(ALICE), []);
    });
  });
});
