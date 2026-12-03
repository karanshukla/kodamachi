import assert from "node:assert";
import { test, describe, beforeEach, mock } from "bun:test";

import type { Agent } from "@atproto/lex-client";

import type { Question } from "../services/inbox-store";
import { SpaceInboxStore, SpaceRepoInboxStore } from "../services/space-inbox-store";
import { MemoryInboxSpaceDirectory, spaceOf } from "./helpers/memory-inbox-space-directory";
import { MemoryQuestionRepos } from "./helpers/memory-question-repos";
import { MemoryInboxStore } from "./helpers/memory-inbox-store";

const ALICE = "did:plc:alice";

const question = (tid: string, createdAt = "2026-12-01T00:00:00.000Z"): Question => ({
  tid,
  message: `question ${tid}`,
  createdAt,
});

describe("SpaceRepoInboxStore", () => {
  let directory: MemoryInboxSpaceDirectory;
  let repos: MemoryQuestionRepos;
  let agentFor: ReturnType<typeof mock<(recipient: string) => Promise<Agent>>>;
  let store: SpaceRepoInboxStore;

  beforeEach(() => {
    directory = new MemoryInboxSpaceDirectory();
    repos = new MemoryQuestionRepos();
    agentFor = mock(async () => ({}) as Agent);
    store = new SpaceRepoInboxStore(directory, agentFor, repos.open);
  });

  test("writes nothing for a recipient with no space", async () => {
    await store.putIgnoringDuplicates(ALICE, [question("q1")]);

    assert.strictEqual(repos.open.mock.calls.length, 0);
    assert.strictEqual(agentFor.mock.calls.length, 0);
  });

  test("writes into the recipient's space", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));

    await store.putIgnoringDuplicates(ALICE, [question("q1"), question("q2")]);

    assert.deepStrictEqual(repos.tids(spaceOf(ALICE)), ["q1", "q2"]);
  });

  test("lists nothing for a recipient with no space", async () => {
    assert.deepStrictEqual(await store.list(ALICE), []);
    assert.strictEqual(agentFor.mock.calls.length, 0);
  });

  test("lists the questions in the recipient's space as theirs", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));
    await store.putIgnoringDuplicates(ALICE, [question("q1")]);

    assert.deepStrictEqual(await store.list(ALICE), [{ ...question("q1"), recipient: ALICE }]);
  });

  test("finds a question by tid", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));
    await store.putIgnoringDuplicates(ALICE, [question("q1"), question("q2")]);

    assert.strictEqual((await store.find(ALICE, "q2"))?.tid, "q2");
    assert.strictEqual(await store.find(ALICE, "q3"), undefined);
  });

  test("removes a question from the recipient's space", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));
    await store.putIgnoringDuplicates(ALICE, [question("q1"), question("q2")]);

    await store.remove(ALICE, "q1");

    assert.deepStrictEqual(repos.tids(spaceOf(ALICE)), ["q2"]);
  });

  test("clears the recipient's space", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));
    await store.putIgnoringDuplicates(ALICE, [question("q1")]);

    await store.clear(ALICE);

    assert.deepStrictEqual(repos.tids(spaceOf(ALICE)), []);
  });

  test("removing or clearing for a recipient with no space signs nobody in", async () => {
    await store.remove(ALICE, "q1");
    await store.clear(ALICE);

    assert.strictEqual(agentFor.mock.calls.length, 0);
  });
});

describe("SpaceInboxStore", () => {
  let queue: MemoryInboxStore;
  let owned: MemoryInboxStore;
  let store: SpaceInboxStore;

  beforeEach(() => {
    queue = new MemoryInboxStore();
    owned = new MemoryInboxStore();
    store = new SpaceInboxStore(queue, owned);
  });

  test("writes new questions to the bot's queue", async () => {
    await store.putIgnoringDuplicates(ALICE, [question("q1")]);

    assert.deepStrictEqual(queue.tids(ALICE), ["q1"]);
    assert.deepStrictEqual(owned.tids(ALICE), []);
  });

  test("lists a question in both repos once", async () => {
    queue.seed(ALICE, question("q1"));
    owned.seed(ALICE, question("q1"));

    assert.deepStrictEqual(
      (await store.list(ALICE)).map((m) => m.tid),
      ["q1"]
    );
  });

  test("lists queued and owned questions newest first", async () => {
    owned.seed(ALICE, question("old", "2026-12-01T00:00:00.000Z"));
    queue.seed(ALICE, question("new", "2026-12-02T00:00:00.000Z"));
    owned.seed(ALICE, question("mid", "2026-12-01T12:00:00.000Z"));

    assert.deepStrictEqual(
      (await store.list(ALICE)).map((m) => m.tid),
      ["new", "mid", "old"]
    );
  });

  test("finds a question still in the queue", async () => {
    queue.seed(ALICE, question("q1"));

    assert.strictEqual((await store.find(ALICE, "q1"))?.tid, "q1");
  });

  test("removes a question from both repos", async () => {
    queue.seed(ALICE, question("q1"));
    owned.seed(ALICE, question("q1"));

    await store.remove(ALICE, "q1");

    assert.deepStrictEqual(queue.tids(ALICE), []);
    assert.deepStrictEqual(owned.tids(ALICE), []);
  });

  test("clears both repos", async () => {
    queue.seed(ALICE, question("q1"));
    owned.seed(ALICE, question("q2"));

    await store.clear(ALICE);

    assert.strictEqual(queue.size + owned.size, 0);
  });
});
