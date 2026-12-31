import assert from "node:assert";
import { Database as BunSqlite } from "bun:sqlite";
import { test, describe, beforeEach, afterEach, mock } from "bun:test";

import type { AccountAgent } from "@atproto/lex-client";
import { Kysely, SqliteDialect } from "kysely";
import type { Logger } from "pino";

import { BunSqliteDatabase } from "../database/bun-sqlite-dialect";
import { migrateToLatest, type Database, type DatabaseSchema } from "../database/db";
import { OAUTH_SCOPE } from "../lib/contracts";
import { DRAIN_RETRY_COOLDOWN_MS } from "../services/inbox-spaces";
import type { SpaceApi } from "../services/inbox-space-provisioner";
import {
  BotSession,
  createInboxSpaces,
  grantsInboxSpace,
  type InboxSpaces,
  type RecipientSession,
} from "../services/inbox-spaces";
import { KyselyDrainMarker } from "../services/inbox-drain-marker";
import { spaceOf } from "./helpers/memory-inbox-space-directory";
import { MemoryAnswerRepos } from "./helpers/memory-answer-repos";
import { MemoryQuestionRepos } from "./helpers/memory-question-repos";

describe("grantsInboxSpace", () => {
  test("grants with the inbox space scope", () => {
    assert.ok(grantsInboxSpace(OAUTH_SCOPE));
  });

  test("grants it with its parameters reordered", () => {
    assert.ok(grantsInboxSpace("atproto space:app.kodamachi.inbox?manage=update&manage=create"));
  });

  test("does not grant without it", () => {
    assert.ok(!grantsInboxSpace("atproto repo:app.bsky.feed.post blob:image/*"));
  });

  test("does not grant another space type that shares its prefix", () => {
    assert.ok(!grantsInboxSpace("atproto space:app.kodamachi.inboxes"));
  });
});

describe("BotSession", () => {
  const bot = { did: "did:plc:bot", fetchHandler: async () => new Response() } as AccountAgent;

  test("logs the bot in once", async () => {
    const login = mock(async () => bot);
    const session = new BotSession(login);

    await session.agent();
    await session.agent();

    assert.strictEqual(login.mock.calls.length, 1);
  });

  test("retries a failed bot login", async () => {
    const login = mock(async () => bot);
    login.mockImplementationOnce(async () => {
      throw new Error("PDS down");
    });
    const session = new BotSession(login);

    await assert.rejects(() => session.agent());
    assert.strictEqual(await session.agent(), bot);
    assert.strictEqual(login.mock.calls.length, 2);
  });
});

describe("createInboxSpaces", () => {
  const ALICE = "did:plc:alice";
  const BOT = "did:plc:bot";
  let db: Database;
  let repos: MemoryQuestionRepos;
  let answers: MemoryAnswerRepos;
  let scope: string;
  let restored: RecipientSession | undefined;
  let spaceApi: { [K in keyof SpaceApi]: ReturnType<typeof mock<SpaceApi[K]>> };
  let spaces: InboxSpaces;
  let clock: number;
  let warn: ReturnType<typeof mock>;

  // Answers the legacy listRecords the drain makes through @atproto/api.
  const legacyPds = async () => Response.json({ records: [] });

  beforeEach(async () => {
    db = new Kysely<DatabaseSchema>({
      dialect: new SqliteDialect({ database: new BunSqliteDatabase(new BunSqlite(":memory:")) }),
    });
    await migrateToLatest(db);
    await db.insertInto("user_profile").values({ did: ALICE, createdAt: "2026-12-01" }).execute();
    repos = new MemoryQuestionRepos();
    answers = new MemoryAnswerRepos();
    scope = OAUTH_SCOPE;
    restored = { did: ALICE, fetchHandler: legacyPds, getTokenInfo: async () => ({ scope }) };
    spaceApi = {
      findExisting: mock(async () => undefined),
      create: mock(async () => spaceOf(ALICE)),
      addWriter: mock(async () => {}),
    };
    warn = mock(() => {});
    clock = 0;
    const logger = { info: mock(() => {}), warn } as unknown as Logger;
    spaces = createInboxSpaces(db, logger, {
      restore: async () => restored,
      bot: async () => ({ did: BOT, fetchHandler: async () => new Response() }) as AccountAgent,
      openRepo: repos.open,
      openAnswers: answers.open,
      spaceApi,
      now: () => clock,
    });
  });

  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

  afterEach(async () => {
    await db.destroy();
  });

  test("provisions and drains a user who granted the inbox space", async () => {
    await spaces.store.putIgnoringDuplicates(ALICE, [
      { tid: "t1", message: "asked earlier", createdAt: "2026-12-01T00:00:00.000Z" },
    ]);

    const outcome = await spaces.signIn(ALICE);

    assert.strictEqual(outcome?.backfilled, 1);
    assert.deepStrictEqual(spaceApi.addWriter.mock.calls[0].slice(1), [spaceOf(ALICE), BOT]);
    assert.deepStrictEqual(repos.tids(spaceOf(ALICE), ALICE), ["t1"]);
  });

  test("keeps the bot's own inbox when it signs in again", async () => {
    await db.insertInto("user_profile").values({ did: BOT, createdAt: "2026-12-01" }).execute();
    restored = { did: BOT, fetchHandler: legacyPds, getTokenInfo: async () => ({ scope }) };
    spaceApi.create.mockImplementation(async () => spaceOf(BOT));
    await spaces.store.putIgnoringDuplicates(BOT, [
      { tid: "t1", message: "asked the bot", createdAt: "2026-12-01T00:00:00.000Z" },
    ]);

    await spaces.signIn(BOT);
    await spaces.signIn(BOT);

    assert.deepStrictEqual(
      (await spaces.store.list(BOT)).map((m) => m.tid),
      ["t1"]
    );
  });

  test("keeps a user's answers in their own repo in their space", async () => {
    await spaces.signIn(ALICE);

    await spaces.answers.record(ALICE, {
      question: "q",
      answer: "a",
      post: `at://${ALICE}/app.bsky.feed.post/3kpost`,
      createdAt: "2026-12-02T00:00:00.000Z",
    });

    assert.deepStrictEqual(answers.rkeys(spaceOf(ALICE), ALICE), ["3kpost"]);
  });

  test("queues new questions with the bot once the space exists", async () => {
    await spaces.signIn(ALICE);

    await spaces.store.putIgnoringDuplicates(ALICE, [
      { tid: "t2", message: "asked later", createdAt: "2026-12-02T00:00:00.000Z" },
    ]);

    assert.deepStrictEqual(repos.tids(spaceOf(ALICE), BOT), ["t2"]);
    assert.deepStrictEqual(
      (await spaces.store.list(ALICE)).map((m) => m.tid),
      ["t2"]
    );
  });

  test("leaves a user without the grant on the table", async () => {
    scope = "atproto repo:app.bsky.feed.post";

    assert.strictEqual(await spaces.signIn(ALICE), undefined);
    assert.strictEqual(spaceApi.create.mock.calls.length, 0);
  });

  test("refuses to sign in a user with no OAuth session", async () => {
    restored = undefined;

    await assert.rejects(() => spaces.signIn(ALICE), /No OAuth session/);
  });

  describe("ensureDrained", () => {
    test("drains an undrained user on first read", async () => {
      await spaces.ensureDrained(ALICE);
      await settled();

      assert.deepStrictEqual(repos.tids(spaceOf(ALICE), ALICE), []);
      assert.strictEqual(spaceApi.create.mock.calls.length, 1);
      assert.strictEqual(await new KyselyDrainMarker(db).isDrained(ALICE), true);
    });

    test("does not drain a user who is already drained", async () => {
      await spaces.signIn(ALICE);
      spaceApi.findExisting.mockClear();

      await spaces.ensureDrained(ALICE);
      await settled();

      assert.strictEqual(spaceApi.findExisting.mock.calls.length, 0);
    });

    test("starts one drain for concurrent reads", async () => {
      await Promise.all([spaces.ensureDrained(ALICE), spaces.ensureDrained(ALICE)]);
      await spaces.signIn(ALICE);
      await settled();

      assert.strictEqual(spaceApi.create.mock.calls.length, 1);
    });

    test("shares a run with a sign-in that is already under way", async () => {
      const signingIn = spaces.signIn(ALICE);
      await spaces.ensureDrained(ALICE);
      await signingIn;
      await settled();

      assert.strictEqual(spaceApi.create.mock.calls.length, 1);
    });

    test("does not retry a failed drain within the cooldown", async () => {
      restored = undefined;
      await spaces.ensureDrained(ALICE);
      await settled();
      restored = { did: ALICE, fetchHandler: legacyPds, getTokenInfo: async () => ({ scope }) };

      clock = DRAIN_RETRY_COOLDOWN_MS - 1;
      await spaces.ensureDrained(ALICE);
      await settled();

      assert.strictEqual(spaceApi.create.mock.calls.length, 0);
      assert.strictEqual(warn.mock.calls.length, 1);
    });

    test("retries a failed drain after the cooldown", async () => {
      restored = undefined;
      await spaces.ensureDrained(ALICE);
      await settled();
      restored = { did: ALICE, fetchHandler: legacyPds, getTokenInfo: async () => ({ scope }) };

      clock = DRAIN_RETRY_COOLDOWN_MS;
      await spaces.ensureDrained(ALICE);
      await settled();

      assert.strictEqual(spaceApi.create.mock.calls.length, 1);
    });

    test("leaves a user without the grant alone until the cooldown passes", async () => {
      scope = "atproto repo:app.bsky.feed.post";
      await spaces.ensureDrained(ALICE);
      await settled();
      scope = OAUTH_SCOPE;

      await spaces.ensureDrained(ALICE);
      await settled();

      assert.strictEqual(spaceApi.create.mock.calls.length, 0);
    });
  });
});
