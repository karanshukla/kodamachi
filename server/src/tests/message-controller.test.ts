import assert from "node:assert";
import { test, describe, afterEach, mock } from "bun:test";

import { createMessageHono, type MessageDeps } from "#/hono/message-routes";
import { INBOX_CLOSED, MESSAGE_NOT_FOUND, RECIPIENT_NOT_FOUND } from "#/services/message-service";
import { withTestSession, sessionHeader } from "./helpers/hono-test";

import type { AppContext } from "#/index";
import type { AppSessionData } from "#/auth/session";

describe("Messages (Hono)", () => {
  afterEach(() => {
    mock.clearAllMocks();
  });

  // dbResult is what any ctx.db select resolves to.
  function makeCtx(dbResult: any = null): AppContext {
    return {
      db: {
        selectFrom: mock(() => ({
          selectAll: mock(function (this: any) {
            return this as any;
          }),
          where: mock(function (this: any) {
            return this as any;
          }),
          executeTakeFirst: mock(async () => dbResult),
        })),
      } as any,
      oauthClient: {
        restore: mock(async () => ({ sub: "did:foo" })),
      } as any,
      resolver: {} as any,
      idResolver: {} as any,
      logger: { info: mock(), error: mock(), warn: mock(), debug: mock() } as any,
    };
  }

  function makeService(overrides: any = {}): any {
    return {
      addExampleMessages: mock(async () => [{ tid: "t1", message: "hello" }]),
      respondToMessage: mock(async () => ({ success: true })),
      sendMessage: mock(async () => ({ tid: "t2" })),
      getMessages: mock(async () => []),
      deleteMessage: mock(async () => {}),
      deleteUserData: mock(async () => {}),
      moveLegacyRecordsToInbox: mock(async () => ({ imported: 0, deleted: 0, errors: [] })),
      warmImageService: mock(async () => {}),
      ...overrides,
    };
  }

  function makeNotificationService(overrides: any = {}): any {
    return {
      sendNewMessageNotification: mock(async () => {}),
      deleteAllSubscriptionsForUser: mock(async () => {}),
      ...overrides,
    };
  }

  function makeApp(
    opts: {
      dbResult?: any;
      serviceOverride?: any;
      notificationOverride?: any;
      revokeSession?: any;
      session?: AppSessionData | null;
      oauthRestore?: any;
      spaces?: AppContext["spaces"];
    } = {}
  ) {
    const ctx = { ...makeCtx(opts.dbResult ?? null), spaces: opts.spaces };
    if (opts.oauthRestore !== undefined) {
      (ctx as any).oauthClient.restore = opts.oauthRestore;
    }
    const service = makeService(opts.serviceOverride);
    const notifications = makeNotificationService(opts.notificationOverride);
    const auth = { revokeSession: opts.revokeSession ?? mock(async () => {}) };
    const app = withTestSession(
      createMessageHono(ctx, {
        messageService: service,
        notificationService: notifications,
        authService: auth,
      } as unknown as MessageDeps)
    );
    return {
      app,
      service,
      notifications,
      auth,
      ctx,
      headers: sessionHeader(opts.session ?? { did: "did:foo" }),
    };
  }

  const jsonHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json" });
  const restoreSuccess = mock(async () => ({ sub: "did:foo" }));
  const restoreNull = mock(async () => null);

  describe("POST /messages/warm-image", () => {
    test("returns 403 when no session", async () => {
      const { app, service } = makeApp({ session: null });
      const res = await app.request("/messages/warm-image", {
        method: "POST",
        headers: sessionHeader(null),
      });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(service.warmImageService.mock.calls.length, 0);
    });

    test("accepts the hint and asks the service to warm", async () => {
      const { app, service, headers } = makeApp();
      const res = await app.request("/messages/warm-image", { method: "POST", headers });
      assert.strictEqual(res.status, 202);
      assert.strictEqual(service.warmImageService.mock.calls.length, 1);
    });

    test("still answers 202 when the warm itself fails", async () => {
      // The caller is typing, not waiting: a warm that cannot reach the image
      // service must not surface as a failed request.
      const { app, headers } = makeApp({
        serviceOverride: {
          warmImageService: mock(async () => {
            throw new Error("unreachable");
          }),
        },
      });
      const res = await app.request("/messages/warm-image", { method: "POST", headers });
      assert.strictEqual(res.status, 202);
    });
  });

  describe("POST /messages/example", () => {
    test("returns 403 when no session", async () => {
      const { app } = makeApp({ session: null });
      const res = await app.request("/messages/example", {
        method: "POST",
        headers: jsonHeaders(sessionHeader(null)),
        body: JSON.stringify({ recipient: "did:foo" }),
      });
      assert.strictEqual(res.status, 403);
    });

    test("returns messages on success", async () => {
      const { app, headers } = makeApp();
      const res = await app.request("/messages/example", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo" }),
      });
      assert.strictEqual(res.status, 200);
    });

    test("returns 500 when service throws", async () => {
      const { app, headers } = makeApp({
        serviceOverride: {
          addExampleMessages: mock(async () => {
            throw new Error("db");
          }),
        },
      });
      const res = await app.request("/messages/example", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo" }),
      });
      assert.strictEqual(res.status, 500);
    });

    test("passes the requester's uiLocale from user_settings through to the service (#405)", async () => {
      const { app, service, headers } = makeApp({ dbResult: { uiLocale: "en" } });
      const res = await app.request("/messages/example", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo" }),
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(service.addExampleMessages.mock.calls.length, 1);
      assert.deepStrictEqual(service.addExampleMessages.mock.calls[0], ["did:foo", "en"]);
    });

    test("passes undefined uiLocale through when the user has no settings row", async () => {
      const { app, service, headers } = makeApp({ dbResult: null });
      const res = await app.request("/messages/example", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo" }),
      });
      assert.strictEqual(res.status, 200);
      assert.deepStrictEqual(service.addExampleMessages.mock.calls[0], ["did:foo", undefined]);
    });
  });

  describe("POST /messages/respond", () => {
    const validBody = {
      tid: "t1",
      recipient: "did:foo",
      original: "question",
      response: "hi",
    };

    test("returns 400 when required fields are missing", async () => {
      const { app, headers } = makeApp();
      const res = await app.request("/messages/respond", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ tid: "", recipient: "", response: "" }),
      });
      assert.strictEqual(res.status, 400);
    });

    test("returns 403 when no session", async () => {
      const { app } = makeApp({ session: null });
      const res = await app.request("/messages/respond", {
        method: "POST",
        headers: jsonHeaders(sessionHeader(null)),
        body: JSON.stringify(validBody),
      });
      assert.strictEqual(res.status, 403);
    });

    test("returns isLoggedIn:false when agent is null (restore returns null)", async () => {
      const { app, headers } = makeApp({ oauthRestore: restoreNull });
      const res = await app.request("/messages/respond", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify(validBody),
      });
      const body = await res.json();
      assert.deepStrictEqual(body, { isLoggedIn: false, profile: null, did: null });
    });

    const POST_URI = "at://did:foo/app.bsky.feed.post/3kpost";

    const respondRecordingWith = async (record: any, respondToMessage: any) => {
      const made = makeApp({
        oauthRestore: restoreSuccess,
        spaces: {
          store: {} as any,
          answers: { record } as any,
          signIn: mock(async () => undefined),
          ensureDrained: mock(async () => {}),
        },
        serviceOverride: { respondToMessage },
      });
      const res = await made.app.request("/messages/respond", {
        method: "POST",
        headers: jsonHeaders(made.headers),
        body: JSON.stringify(validBody),
      });
      return { res, ctx: made.ctx };
    };

    test("records the answer against its post without naming the message", async () => {
      const record = mock(async (_did: string, _answer: any) => {});
      await respondRecordingWith(
        record,
        mock(async () => ({ success: true, uri: POST_URI }))
      );
      const [did, { createdAt, ...answer }] = record.mock.calls[0];
      assert.strictEqual(did, "did:foo");
      assert.ok(!Number.isNaN(Date.parse(createdAt)));
      assert.deepStrictEqual(answer, { question: "question", answer: "hi", post: POST_URI });
    });

    test("reports the reply as posted when recording the answer fails", async () => {
      const { res, ctx } = await respondRecordingWith(
        mock(async () => {
          throw new Error("space host down");
        }),
        mock(async () => ({ success: true, uri: POST_URI }))
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual((ctx.logger.warn as any).mock.calls.length, 1);
    });

    test("records nothing when the reply did not post", async () => {
      const record = mock(async () => {});
      const { res } = await respondRecordingWith(
        record,
        mock(async () => {
          throw new Error("Bluesky down");
        })
      );
      assert.strictEqual(res.status, 500);
      assert.strictEqual(record.mock.calls.length, 0);
    });

    test("returns result on success", async () => {
      const { app, headers } = makeApp({ oauthRestore: restoreSuccess });
      const res = await app.request("/messages/respond", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify(validBody),
      });
      const body = await res.json();
      assert.deepStrictEqual(body, { success: true });
    });

    test("passes includeQuestionAsImage=true to service when present in body", async () => {
      const { app, service, headers } = makeApp({ oauthRestore: restoreSuccess });
      await app.request("/messages/respond", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ ...validBody, includeQuestionAsImage: true }),
      });
      const callArgs = service.respondToMessage.mock.calls[0];
      assert.strictEqual(callArgs[5], true);
    });

    test("returns 500 and BLUESKY_POST_FAILED without echoing the exception text", async () => {
      const { app, headers } = makeApp({
        oauthRestore: restoreSuccess,
        serviceOverride: {
          respondToMessage: mock(async () => {
            throw new Error("XRPCError: upstream said secret_detail");
          }),
        },
      });
      const res = await app.request("/messages/respond", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify(validBody),
      });
      assert.strictEqual(res.status, 500);
      const body = await res.json();
      assert.strictEqual(body.error, "BLUESKY_POST_FAILED");
      assert.ok(!JSON.stringify(body).includes("secret_detail"));
    });

    test("returns 500 when service throws", async () => {
      const { app, headers } = makeApp({
        oauthRestore: restoreSuccess,
        serviceOverride: {
          respondToMessage: mock(async () => {
            throw new Error("bluesky error");
          }),
        },
      });
      const res = await app.request("/messages/respond", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify(validBody),
      });
      assert.strictEqual(res.status, 500);
    });
  });

  describe("POST /messages/send", () => {
    test("returns 400 when recipient or message missing", async () => {
      const { app, headers } = makeApp();
      const res = await app.request("/messages/send", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 400);
    });

    test("returns result on success", async () => {
      const { app, headers } = makeApp();
      const res = await app.request("/messages/send", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo", message: "hello" }),
      });
      const body = await res.json();
      assert.deepStrictEqual(body, { tid: "t2" });
    });

    test("limits a question by bytes, as its record does", async () => {
      const { app, headers, service } = makeApp();
      const send = (message: string) =>
        app.request("/messages/send", {
          method: "POST",
          headers: jsonHeaders(headers),
          body: JSON.stringify({ recipient: "did:foo", message }),
        });
      assert.strictEqual((await send("質".repeat(167))).status, 400);
      assert.strictEqual(service.sendMessage.mock.calls.length, 0);
      assert.strictEqual((await send("質".repeat(166))).status, 200);
      assert.strictEqual((await send("x".repeat(500))).status, 200);
    });

    test("triggers sendNewMessageNotification (fire-and-forget) on success", async () => {
      const { app, notifications, headers } = makeApp();
      await app.request("/messages/send", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:recipient", message: "hi" }),
      });
      assert.strictEqual(notifications.sendNewMessageNotification.mock.calls.length, 1);
      assert.strictEqual(
        notifications.sendNewMessageNotification.mock.calls[0][0],
        "did:recipient"
      );
    });

    test("logs an error when the fire-and-forget push notification rejects", async () => {
      const { app, ctx, headers } = makeApp({
        notificationOverride: {
          sendNewMessageNotification: mock(async () => {
            throw new Error("push failed");
          }),
        },
      });
      await app.request("/messages/send", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:recipient", message: "hi" }),
      });
      await new Promise((resolve) => setImmediate(resolve));
      assert.strictEqual((ctx.logger.error as any).mock.calls.length, 1);
    });

    test("returns 404 and USER_NOT_FOUND for the recipient-not-found sentinel", async () => {
      const { app, headers } = makeApp({
        serviceOverride: {
          sendMessage: mock(async () => {
            throw new Error(RECIPIENT_NOT_FOUND);
          }),
        },
      });
      const res = await app.request("/messages/send", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo", message: "hi" }),
      });
      assert.strictEqual(res.status, 404);
      assert.strictEqual((await res.json()).error, "USER_NOT_FOUND");
    });

    test("returns 403 and INBOX_CLOSED for the closed-inbox sentinel", async () => {
      const { app, headers } = makeApp({
        serviceOverride: {
          sendMessage: mock(async () => {
            throw new Error(INBOX_CLOSED);
          }),
        },
      });
      const res = await app.request("/messages/send", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo", message: "hi" }),
      });
      assert.strictEqual(res.status, 403);
      assert.strictEqual((await res.json()).error, "INBOX_CLOSED");
    });

    test("returns 500 when service throws other error", async () => {
      const { app, headers } = makeApp({
        serviceOverride: {
          sendMessage: mock(async () => {
            throw new Error("db exploded");
          }),
        },
      });
      const res = await app.request("/messages/send", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo", message: "hi" }),
      });
      assert.strictEqual(res.status, 500);
    });

    test("returns 500 and MESSAGE_SEND_FAILED without echoing the exception text", async () => {
      const { app, headers } = makeApp({
        serviceOverride: {
          sendMessage: mock(async () => {
            throw new Error("SQLITE_ERROR: no such column: secret_column");
          }),
        },
      });
      const res = await app.request("/messages/send", {
        method: "POST",
        headers: jsonHeaders(headers),
        body: JSON.stringify({ recipient: "did:foo", message: "hi" }),
      });
      assert.strictEqual(res.status, 500);
      const body = await res.json();
      assert.strictEqual(body.error, "MESSAGE_SEND_FAILED");
      assert.ok(!JSON.stringify(body).includes("secret_column"));
    });
  });

  describe("GET /messages/:recipient", () => {
    test("returns 403 when no session", async () => {
      const { app } = makeApp({ session: null });
      const res = await app.request("/messages/foo", { headers: sessionHeader(null) });
      assert.strictEqual(res.status, 403);
    });

    test("returns messages on success", async () => {
      const { app, headers } = makeApp({
        serviceOverride: { getMessages: mock(async () => [{ tid: "t1" }]) },
      });
      const res = await app.request("/messages/foo", { headers });
      const body = await res.json();
      assert.deepStrictEqual(body, { messages: [{ tid: "t1" }] });
    });

    test("starts the inbox space drain for the signed-in user before reading", async () => {
      const ensureDrained = mock(async () => {});
      const { app, headers } = makeApp({
        spaces: {
          store: {} as any,
          answers: {} as any,
          signIn: mock(async () => undefined),
          ensureDrained,
        },
      });
      await app.request("/messages/foo", { headers });
      assert.deepStrictEqual(ensureDrained.mock.calls, [["did:foo"]]);
    });

    test("returns 404 when service throws with 'not exist'", async () => {
      const { app, headers } = makeApp({
        serviceOverride: {
          getMessages: mock(async () => {
            throw new Error("Profile does not exist");
          }),
        },
      });
      const res = await app.request("/messages/foo", { headers });
      assert.strictEqual(res.status, 404);
    });

    test("returns 500 on other error", async () => {
      const { app, headers } = makeApp({
        serviceOverride: {
          getMessages: mock(async () => {
            throw new Error("db error");
          }),
        },
      });
      const res = await app.request("/messages/foo", { headers });
      assert.strictEqual(res.status, 500);
    });
  });

  describe("DELETE /messages/:tid", () => {
    test("returns 404 when the tid segment is absent", async () => {
      const { app, headers } = makeApp();
      const res = await app.request("/messages/", { headers, method: "DELETE" });
      assert.strictEqual(res.status, 404);
    });

    test("returns 403 when no session", async () => {
      const { app } = makeApp({ session: null });
      const res = await app.request("/messages/t1", {
        method: "DELETE",
        headers: sessionHeader(null),
      });
      assert.strictEqual(res.status, 403);
    });

    test("returns isLoggedIn:false when agent is null", async () => {
      const { app, headers } = makeApp({ oauthRestore: restoreNull });
      const res = await app.request("/messages/t1", { method: "DELETE", headers });
      const body = await res.json();
      assert.deepStrictEqual(body, { isLoggedIn: false, profile: null, did: null });
    });

    test("returns success on delete", async () => {
      const { app, headers } = makeApp({ oauthRestore: restoreSuccess });
      const res = await app.request("/messages/t1", { method: "DELETE", headers });
      const body = await res.json();
      assert.deepStrictEqual(body, { success: true });
    });

    test("returns 404 and MESSAGE_NOT_FOUND for the not-found sentinel", async () => {
      const { app, headers } = makeApp({
        oauthRestore: restoreSuccess,
        serviceOverride: {
          deleteMessage: mock(async () => {
            throw new Error(MESSAGE_NOT_FOUND);
          }),
        },
      });
      const res = await app.request("/messages/t1", { method: "DELETE", headers });
      assert.strictEqual(res.status, 404);
      assert.strictEqual((await res.json()).error, "MESSAGE_NOT_FOUND");
    });

    test("returns 500 on other error", async () => {
      const { app, headers } = makeApp({
        oauthRestore: restoreSuccess,
        serviceOverride: {
          deleteMessage: mock(async () => {
            throw new Error("db exploded");
          }),
        },
      });
      const res = await app.request("/messages/t1", { method: "DELETE", headers });
      assert.strictEqual(res.status, 500);
    });

    test("returns 500 and MESSAGE_DELETE_FAILED without echoing the exception text", async () => {
      const { app, headers } = makeApp({
        oauthRestore: restoreSuccess,
        serviceOverride: {
          deleteMessage: mock(async () => {
            throw new Error("SQLITE_ERROR: no such column: secret_column");
          }),
        },
      });
      const res = await app.request("/messages/t1", { method: "DELETE", headers });
      assert.strictEqual(res.status, 500);
      const body = await res.json();
      assert.strictEqual(body.error, "MESSAGE_DELETE_FAILED");
      assert.ok(!JSON.stringify(body).includes("secret_column"));
    });
  });

  describe("DELETE /delete-account", () => {
    test("returns 403 when no session", async () => {
      const { app } = makeApp({ session: null });
      const res = await app.request("/delete-account", {
        method: "DELETE",
        headers: sessionHeader(null),
      });
      assert.strictEqual(res.status, 403);
    });

    test("returns 401 when agent is null", async () => {
      const { app, headers } = makeApp({ oauthRestore: restoreNull });
      const res = await app.request("/delete-account", { method: "DELETE", headers });
      assert.strictEqual(res.status, 401);
    });

    test("returns success on delete", async () => {
      const { app, headers } = makeApp({ oauthRestore: restoreSuccess });
      const res = await app.request("/delete-account", { method: "DELETE", headers });
      const body = await res.json();
      assert.deepStrictEqual(body, { success: true });
    });

    test("revokes the OAuth session so no tokens outlive the account", async () => {
      const { app, auth, headers } = makeApp({ oauthRestore: restoreSuccess });
      await app.request("/delete-account", { method: "DELETE", headers });
      assert.deepStrictEqual(auth.revokeSession.mock.calls[0], ["did:foo"]);
    });

    test("still reports success, and logs, when revoking the OAuth session fails", async () => {
      const { app, ctx, headers } = makeApp({
        oauthRestore: restoreSuccess,
        revokeSession: mock(async () => {
          throw new Error("authorization server unreachable");
        }),
      });
      const res = await app.request("/delete-account", { method: "DELETE", headers });
      assert.deepStrictEqual(await res.json(), { success: true });
      assert.strictEqual((ctx.logger.error as any).mock.calls.length, 1);
    });

    test("drops push subscriptions (fire-and-forget) on success", async () => {
      const { app, notifications, headers } = makeApp({ oauthRestore: restoreSuccess });
      await app.request("/delete-account", { method: "DELETE", headers });
      assert.strictEqual(notifications.deleteAllSubscriptionsForUser.mock.calls.length, 1);
      assert.strictEqual(notifications.deleteAllSubscriptionsForUser.mock.calls[0][0], "did:foo");
    });

    test("logs an error when dropping push subscriptions (fire-and-forget) rejects", async () => {
      const { app, ctx, headers } = makeApp({
        oauthRestore: restoreSuccess,
        notificationOverride: {
          deleteAllSubscriptionsForUser: mock(async () => {
            throw new Error("db unavailable");
          }),
        },
      });
      await app.request("/delete-account", { method: "DELETE", headers });
      await new Promise((resolve) => setImmediate(resolve));
      assert.strictEqual((ctx.logger.error as any).mock.calls.length, 1);
    });

    test("returns 500 when service throws", async () => {
      const { app, headers } = makeApp({
        oauthRestore: restoreSuccess,
        serviceOverride: {
          deleteUserData: mock(async () => {
            throw new Error("delete failed");
          }),
        },
      });
      const res = await app.request("/delete-account", { method: "DELETE", headers });
      assert.strictEqual(res.status, 500);
    });

    test("returns 500 and ACCOUNT_DELETE_FAILED without echoing the exception text", async () => {
      const { app, headers } = makeApp({
        oauthRestore: restoreSuccess,
        serviceOverride: {
          deleteUserData: mock(async () => {
            throw new Error("SQLITE_ERROR: no such column: secret_column");
          }),
        },
      });
      const res = await app.request("/delete-account", { method: "DELETE", headers });
      assert.strictEqual(res.status, 500);
      const body = await res.json();
      assert.strictEqual(body.error, "ACCOUNT_DELETE_FAILED");
      assert.ok(!JSON.stringify(body).includes("secret_column"));
    });
  });

  describe("POST /messages/sync", () => {
    test("returns 403 when no session", async () => {
      const { app } = makeApp({ session: null });
      const res = await app.request("/messages/sync", {
        method: "POST",
        headers: sessionHeader(null),
      });
      assert.strictEqual(res.status, 403);
    });

    const noSpace = (signIn = mock(async () => undefined)) => ({
      store: {} as any,
      answers: {} as any,
      signIn,
      ensureDrained: mock(async () => {}),
    });

    test("drains into the inbox space", async () => {
      const signIn = mock(async () => ({
        backfilled: 2,
        drained: 1,
        dequeued: 3,
        skipped: [],
        deleteErrors: [{ rkey: "q9", error: "bot PDS down" }],
      }));
      const { app, headers, service } = makeApp({
        oauthRestore: restoreSuccess,
        spaces: {
          store: {} as any,
          answers: {} as any,
          signIn,
          ensureDrained: mock(async () => {}),
        },
      });
      const res = await app.request("/messages/sync", { method: "POST", headers });
      const body = await res.json();
      assert.deepStrictEqual(body, {
        success: true,
        syncedCount: 6,
        errorCount: 1,
        errors: [{ tid: "q9", error: "bot PDS down" }],
      });
      assert.strictEqual(service.moveLegacyRecordsToInbox.mock.calls.length, 0);
    });

    test("moves legacy records into the table for a user without an inbox space", async () => {
      const { app, headers, service } = makeApp({
        oauthRestore: restoreSuccess,
        spaces: noSpace(),
        serviceOverride: {
          moveLegacyRecordsToInbox: mock(async () => ({
            imported: 2,
            deleted: 1,
            errors: [{ rkey: "q3", error: "delete failed" }],
          })),
        },
      });
      const res = await app.request("/messages/sync", { method: "POST", headers });
      const body = await res.json();
      assert.deepStrictEqual(body, {
        success: true,
        syncedCount: 2,
        errorCount: 1,
        errors: [{ tid: "q3", error: "delete failed" }],
      });
      assert.strictEqual(service.moveLegacyRecordsToInbox.mock.calls.length, 1);
    });

    test("moves legacy records into the table when spaces are not configured", async () => {
      const { app, headers, service } = makeApp({ oauthRestore: restoreSuccess });
      const res = await app.request("/messages/sync", { method: "POST", headers });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(service.moveLegacyRecordsToInbox.mock.calls.length, 1);
    });

    test("moves legacy records into the table when the inbox space sign-in fails", async () => {
      const { app, headers, service } = makeApp({
        oauthRestore: restoreSuccess,
        spaces: noSpace(
          mock(async () => {
            throw new Error("space host down");
          })
        ),
      });
      const res = await app.request("/messages/sync", { method: "POST", headers });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(service.moveLegacyRecordsToInbox.mock.calls.length, 1);
    });

    test("returns 401 when the agent cannot be restored", async () => {
      const { app, headers } = makeApp({ oauthRestore: restoreNull, spaces: noSpace() });
      const res = await app.request("/messages/sync", { method: "POST", headers });
      assert.strictEqual(res.status, 401);
    });

    test("returns 500 when moving legacy records fails", async () => {
      const { app, headers } = makeApp({
        oauthRestore: restoreSuccess,
        spaces: noSpace(),
        serviceOverride: {
          moveLegacyRecordsToInbox: mock(async () => {
            throw new Error("list failed");
          }),
        },
      });
      const res = await app.request("/messages/sync", { method: "POST", headers });
      const body = await res.json();
      assert.strictEqual(res.status, 500);
      assert.strictEqual(body.error, "PDS_SYNC_FAILED");
    });
  });
});
