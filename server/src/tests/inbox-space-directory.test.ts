import assert from "node:assert";
import { Database as BunSqlite } from "bun:sqlite";
import { test, describe, beforeEach, afterEach } from "bun:test";

import { Kysely, SqliteDialect } from "kysely";

import { BunSqliteDatabase } from "../database/bun-sqlite-dialect";
import { migrateToLatest, type Database, type DatabaseSchema } from "../database/db";
import { KyselyInboxSpaceDirectory } from "../services/inbox-space-directory";
import { spaceOf } from "./helpers/memory-inbox-space-directory";

describe("KyselyInboxSpaceDirectory", () => {
  let db: Database;
  let directory: KyselyInboxSpaceDirectory;

  beforeEach(async () => {
    db = new Kysely<DatabaseSchema>({
      dialect: new SqliteDialect({ database: new BunSqliteDatabase(new BunSqlite(":memory:")) }),
    });
    await migrateToLatest(db);
    directory = new KyselyInboxSpaceDirectory(db);
  });

  afterEach(async () => {
    await db.destroy();
  });

  test("finds the space recorded for a recipient", async () => {
    await directory.recordProvisioned("did:plc:alice", spaceOf("did:plc:alice"));

    assert.strictEqual(await directory.spaceFor("did:plc:alice"), spaceOf("did:plc:alice"));
  });

  test("finds no space for a recipient never provisioned", async () => {
    await directory.recordProvisioned("did:plc:alice", spaceOf("did:plc:alice"));

    assert.strictEqual(await directory.spaceFor("did:plc:bob"), undefined);
  });

  test("recording a recipient twice keeps the first space and returns it", async () => {
    await directory.recordProvisioned("did:plc:alice", spaceOf("did:plc:first"));
    const stands = await directory.recordProvisioned("did:plc:alice", spaceOf("did:plc:second"));

    assert.strictEqual(stands, spaceOf("did:plc:first"));
    assert.strictEqual(await directory.spaceFor("did:plc:alice"), spaceOf("did:plc:first"));
  });
});
