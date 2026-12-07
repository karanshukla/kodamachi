import assert from "node:assert";
import { test, describe, beforeEach, mock } from "bun:test";

import { type Logger } from "pino";

import { DualWriteInboxStore } from "../services/dual-write-inbox-store";
import type { Question } from "../services/inbox-store";
import { MemoryDrainMarker } from "./helpers/memory-drain-marker";
import { MemoryInboxStore } from "./helpers/memory-inbox-store";

const ALICE = "did:plc:alice";

const question = (tid: string): Question => ({
  tid,
  message: tid,
  createdAt: "2026-09-13T00:00:00.000Z",
});

describe("DualWriteInboxStore", () => {
  let table: MemoryInboxStore;
  let space: MemoryInboxStore;
  let logger: Logger;
  let marker: MemoryDrainMarker;
  let store: DualWriteInboxStore;

  beforeEach(() => {
    table = new MemoryInboxStore();
    space = new MemoryInboxStore();
    logger = { warn: mock(() => {}) } as unknown as Logger;
    marker = new MemoryDrainMarker();
    marker.drained.add(ALICE);
    store = new DualWriteInboxStore(table, space, marker, logger);
  });

  describe("writes", () => {
    test("writes a question to both the table and the space", async () => {
      await store.putIgnoringDuplicates(ALICE, [question("q1")]);

      assert.ok(table.tids(ALICE).includes("q1"));
      assert.ok(space.tids(ALICE).includes("q1"));
    });

    test("fails when the space write fails, leaving no row in the table", async () => {
      space.failing = true;

      await assert.rejects(() => store.putIgnoringDuplicates(ALICE, [question("q1")]));

      assert.strictEqual(table.size, 0);
    });

    test("still fails with the space error when the rollback fails too", async () => {
      space.failing = true;
      table.remove = async () => {
        throw new Error("table down");
      };

      await assert.rejects(() => store.putIgnoringDuplicates(ALICE, [question("q1")]));
      assert.strictEqual((logger.warn as ReturnType<typeof mock>).mock.calls.length, 1);
    });

    test("fails without touching the space when the table write fails", async () => {
      table.failing = true;

      await assert.rejects(() => store.putIgnoringDuplicates(ALICE, [question("q1")]));

      assert.strictEqual(space.size, 0);
    });
  });

  describe("reads", () => {
    test("lists from the space when it answers", async () => {
      space.seed(ALICE, question("q1"));
      table.seed(ALICE, question("q2"));

      const tids = (await store.list(ALICE)).map((m) => m.tid);

      assert.deepStrictEqual(tids, ["q1"]);
    });

    test("reads the space for a drained recipient", async () => {
      space.seed(ALICE, question("q1"));
      table.seed(ALICE, question("q2"));

      assert.deepStrictEqual(
        (await store.list(ALICE)).map((m) => m.tid),
        ["q1"]
      );
    });

    test("reads the table for a recipient who is not drained", async () => {
      marker.drained.delete(ALICE);
      space.seed(ALICE, question("q1"));
      table.seed(ALICE, question("q2"));

      assert.deepStrictEqual(
        (await store.list(ALICE)).map((m) => m.tid),
        ["q2"]
      );
      assert.strictEqual((await store.find(ALICE, "q2"))?.tid, "q2");
      assert.strictEqual(await store.find(ALICE, "q1"), undefined);
    });

    test("lists from the table when the space read fails, and logs the fallback", async () => {
      space.failing = true;
      table.seed(ALICE, question("q2"));

      const tids = (await store.list(ALICE)).map((m) => m.tid);

      assert.deepStrictEqual(tids, ["q2"]);
      assert.strictEqual((logger.warn as ReturnType<typeof mock>).mock.calls.length, 1);
    });

    test("finds in the space when it answers", async () => {
      space.seed(ALICE, question("q1"));

      assert.strictEqual((await store.find(ALICE, "q1"))?.tid, "q1");
    });

    test("finds in the table when the space lookup fails", async () => {
      space.failing = true;
      table.seed(ALICE, question("q1"));

      assert.strictEqual((await store.find(ALICE, "q1"))?.tid, "q1");
    });
  });

  describe("removes", () => {
    beforeEach(() => {
      table.seed(ALICE, question("q1"));
      space.seed(ALICE, question("q1"));
    });

    test("removes a question from both", async () => {
      await store.remove(ALICE, "q1");

      assert.strictEqual(table.size + space.size, 0);
    });

    test("fails without touching the table when the space remove fails", async () => {
      space.failing = true;

      await assert.rejects(() => store.remove(ALICE, "q1"));

      assert.ok(table.tids(ALICE).includes("q1"));
    });

    test("keeps the question in the table when the table remove fails", async () => {
      table.failing = true;

      await assert.rejects(() => store.remove(ALICE, "q1"));

      assert.ok(table.tids(ALICE).includes("q1"));
      assert.strictEqual(space.size, 0);
    });
  });

  describe("clears", () => {
    beforeEach(() => {
      table.seed(ALICE, question("q1"));
      space.seed(ALICE, question("q1"));
    });

    test("clears the inbox in both", async () => {
      await store.clear(ALICE);

      assert.strictEqual(table.size + space.size, 0);
    });

    test("fails without touching the table when the space clear fails", async () => {
      space.failing = true;

      await assert.rejects(() => store.clear(ALICE));

      assert.ok(table.tids(ALICE).includes("q1"));
    });

    test("keeps the inbox in the table when the table clear fails", async () => {
      table.failing = true;

      await assert.rejects(() => store.clear(ALICE));

      assert.ok(table.tids(ALICE).includes("q1"));
      assert.strictEqual(space.size, 0);
    });
  });
});
