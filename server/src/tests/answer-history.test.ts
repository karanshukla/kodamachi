import assert from "node:assert";
import { test, describe, beforeEach, mock } from "bun:test";

import type { Agent } from "@atproto/lex-client";

import { AnswerHistory } from "../services/answer-history";
import { MemoryAnswerRepos } from "./helpers/memory-answer-repos";
import { MemoryInboxSpaceDirectory, spaceOf } from "./helpers/memory-inbox-space-directory";

const ALICE = "did:plc:alice";

const answered = (postRkey: string, createdAt = "2026-12-01T00:00:00.000Z") => ({
  question: `question ${postRkey}`,
  answer: `answer ${postRkey}`,
  post: `at://${ALICE}/app.bsky.feed.post/${postRkey}`,
  createdAt,
});

describe("AnswerHistory", () => {
  let directory: MemoryInboxSpaceDirectory;
  let repos: MemoryAnswerRepos;
  let agentFor: ReturnType<typeof mock<(did: string) => Promise<Agent>>>;
  let history: AnswerHistory;

  beforeEach(() => {
    directory = new MemoryInboxSpaceDirectory();
    repos = new MemoryAnswerRepos();
    agentFor = mock(async () => ({}) as Agent);
    history = new AnswerHistory(directory, agentFor, repos.open);
  });

  test("records nothing for a user with no space", async () => {
    await history.record(ALICE, answered("p1"));

    assert.strictEqual(agentFor.mock.calls.length, 0);
    assert.strictEqual(repos.open.mock.calls.length, 0);
  });

  test("reports no history for a user with no space", async () => {
    assert.strictEqual(await history.list(ALICE), undefined);
  });

  test("reports an empty history for a user who has a space and no answers", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));

    assert.deepStrictEqual(await history.list(ALICE), []);
  });

  test("keys an answer by its post, so recording it twice leaves one", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));

    await history.record(ALICE, answered("p1"));
    await history.record(ALICE, answered("p1"));

    assert.deepStrictEqual(await history.list(ALICE), [{ rkey: "p1", ...answered("p1") }]);
  });

  test("lists the newest answer first", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));
    await history.record(ALICE, answered("older", "2026-12-01T00:00:00.000Z"));
    await history.record(ALICE, answered("newer", "2026-12-02T00:00:00.000Z"));

    assert.deepStrictEqual(
      (await history.list(ALICE))?.map((a) => a.rkey),
      ["newer", "older"]
    );
  });

  test("removes one answer and leaves the rest", async () => {
    directory.spaces.set(ALICE, spaceOf(ALICE));
    await history.record(ALICE, answered("p1"));
    await history.record(ALICE, answered("p2"));

    await history.remove(ALICE, "p1");

    assert.deepStrictEqual(repos.rkeys(spaceOf(ALICE)), ["p2"]);
  });

  test("removes nothing for a user with no space", async () => {
    await history.remove(ALICE, "p1");

    assert.strictEqual(repos.open.mock.calls.length, 0);
  });
});
