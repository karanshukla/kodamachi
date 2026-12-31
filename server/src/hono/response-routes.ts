import { Hono } from "hono";

import { errorBody } from "#/lib/errors";
import { notAuthenticated, sessionDid } from "./route-helpers";

import type { AppContext } from "#/index";

export function createResponseHono(ctx: AppContext): Hono {
  const app = new Hono();

  /** `available` is false for a user with no inbox space, whose answers are kept nowhere. */
  app.get("/responses", async (c) => {
    const did = sessionDid(c);
    if (!did) return notAuthenticated(c);
    try {
      const responses = await ctx.spaces?.answers.list(did);
      return c.json({ available: responses !== undefined, responses: responses ?? [] });
    } catch (err) {
      ctx.logger.error({ err, did }, "Failed to list responses");
      return c.json(errorBody("RESPONSES_FETCH_FAILED", "Failed to fetch responses"), 500);
    }
  });

  app.delete("/responses/:rkey", async (c) => {
    const did = sessionDid(c);
    if (!did) return notAuthenticated(c);
    const rkey = c.req.param("rkey");
    try {
      await ctx.spaces?.answers.remove(did, rkey);
      return c.json({ success: true });
    } catch (err) {
      ctx.logger.error({ err, did, rkey }, "Failed to remove response");
      return c.json(errorBody("RESPONSE_REMOVE_FAILED", "Failed to remove response"), 500);
    }
  });

  return app;
}
