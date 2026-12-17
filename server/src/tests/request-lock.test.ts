import { describe, it } from "bun:test";
import assert from "node:assert/strict";

import {
  type CompiledQuery,
  type DatabaseConnection,
  type Driver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from "kysely";

import { postgresRequestLock } from "#/auth/request-lock";
import type { DatabaseSchema } from "#/database/db";

type Call = { connection: number; sql: string; parameters: readonly unknown[] };

function recordingDb() {
  const calls: Call[] = [];
  let opened = 0;
  const driver: Driver = {
    init: async () => {},
    acquireConnection: async (): Promise<DatabaseConnection> => {
      const connection = ++opened;
      return {
        executeQuery: async (query: CompiledQuery) => {
          calls.push({ connection, sql: query.sql, parameters: query.parameters });
          return { rows: [] };
        },
        streamQuery: () => {
          throw new Error("not used");
        },
      };
    },
    beginTransaction: async () => {},
    commitTransaction: async () => {},
    rollbackTransaction: async () => {},
    releaseConnection: async () => {},
    destroy: async () => {},
  };
  const db = new Kysely<DatabaseSchema>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (k) => new PostgresIntrospector(k),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  return { db, calls };
}

describe("postgresRequestLock", () => {
  it("unlocks on the connection that locked", async () => {
    const { db, calls } = recordingDb();
    const lock = postgresRequestLock(db);

    const result = await lock("@atproto-oauth-client-did:plc:a", () => {
      calls.push({ connection: 0, sql: "refresh", parameters: [] });
      return "token";
    });

    assert.equal(result, "token");
    assert.deepEqual(calls, [
      {
        connection: 1,
        sql: "select pg_advisory_lock(hashtext($1))",
        parameters: ["@atproto-oauth-client-did:plc:a"],
      },
      { connection: 0, sql: "refresh", parameters: [] },
      {
        connection: 1,
        sql: "select pg_advisory_unlock(hashtext($1))",
        parameters: ["@atproto-oauth-client-did:plc:a"],
      },
    ]);
  });

  it("unlocks when the refresh throws", async () => {
    const { db, calls } = recordingDb();
    const lock = postgresRequestLock(db);

    await assert.rejects(
      async () =>
        await lock("name", () => {
          throw new Error("refresh failed");
        }),
      /refresh failed/
    );

    assert.deepEqual(
      calls.map((c) => c.sql),
      ["select pg_advisory_lock(hashtext($1))", "select pg_advisory_unlock(hashtext($1))"]
    );
  });
});
