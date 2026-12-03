import assert from "node:assert";
import { Database as BunSqlite } from "bun:sqlite";
import { test, describe, beforeEach, afterEach, mock } from "bun:test";

import type { AccountAgent } from "@atproto/lex-client";
import { Kysely, SqliteDialect } from "kysely";
import type { Logger } from "pino";

import { BunSqliteDatabase } from "../database/bun-sqlite-dialect";
import { migrateToLatest, type Database, type DatabaseSchema } from "../database/db";
import { OAUTH_SCOPE } from "../lib/contracts";
import type { SpaceApi } from "../services/inbox-space-provisioner";
import {
  BotSession,
  createInboxSpaces,
  grantsInboxSpace,
  type InboxSpaces,
  type RecipientSession,
} from "../services/inbox-spaces";
import { spaceOf } from "./helpers/memory-inbox-space-directory";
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
  let scope: string;
  let restored: RecipientSession | undefined;
  let spaceApi: { [K in keyof SpaceApi]: ReturnType<typeof mock<SpaceApi[K]>> };
  let spaces: InboxSpaces;

  // Answers the legacy listRecords the drain makes through @atproto/api.
  const legacyPds = async () => Response.json({ records: [] });

  beforeEach(async () => {
    db = new Kysely<DatabaseSchema>({
      dialect: new SqliteDialect({ database: new BunSqliteDatabase(new BunSqlite(":memory:")) }),
    });
    await migrateToLatest(db);
    await db.insertInto("user_profile").values({ did: ALICE, createdAt: "2026-12-01" }).execute();
    repos = new MemoryQuestionRepos();
    scope = OAUTH_SCOPE;
    restored = { did: ALICE, fetchHandler: legacyPds, getTokenInfo: async () => ({ scope }) };
    spaceApi = {
      findExisting: mock(async () => undefined),
      create: mock(async () => spaceOf(ALICE)),
      addWriter: mock(async () => {}),
    };
    const logger = { info: mock(() => {}), warn: mock(() => {}) } as unknown as Logger;
    spaces = createInboxSpaces(db, logger, {
      restore: async () => restored,
      bot: async () => ({ did: BOT, fetchHandler: async () => new Response() }) as AccountAgent,
      openRepo: repos.open,
      spaceApi,
    });
  });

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
});
