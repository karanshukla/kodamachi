import type { RuntimeLock } from "@atproto/oauth-client-node";
import { sql } from "kysely";

import type { Database } from "#/database/db";

/**
 * Serialises OAuth token refreshes across both server regions. Two processes
 * refreshing the same session at once spend the same refresh token twice, and
 * the PDS revokes the session.
 *
 * A session-level advisory lock belongs to the connection that took it, so the
 * lock and unlock run on one pinned connection.
 * @see [request-lock.test.ts](../tests/request-lock.test.ts) — "unlocks on the
 * connection that locked" and "unlocks when the refresh throws".
 */
export const postgresRequestLock =
  (db: Database): RuntimeLock =>
  (name, fn) =>
    db.connection().execute(async (conn) => {
      await sql`select pg_advisory_lock(hashtext(${name}))`.execute(conn);
      try {
        return await fn();
      } finally {
        await sql`select pg_advisory_unlock(hashtext(${name}))`.execute(conn);
      }
    });
