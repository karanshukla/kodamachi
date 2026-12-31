import assert from "node:assert";
import { test, describe, mock } from "bun:test";

import { createResponseHono } from "#/hono/response-routes";
import { sessionHeader, withTestSession } from "./helpers/hono-test";

import type { AppContext } from "#/index";

const ANSWER = {
  rkey: "3kpost",
  question: "q",
  answer: "a",
  post: "at://did:foo/app.bsky.feed.post/3kpost",
  createdAt: "2026-12-01T00:00:00.000Z",
};

function makeApp(answers?: { list?: any; remove?: any; setPinned?: any }) {
  const ctx = {
    logger: { error: mock() },
    spaces: answers && { answers },
  } as unknown as AppContext;
  return withTestSession(createResponseHono(ctx));
}

const signedIn = { headers: sessionHeader({ did: "did:foo" }) };
const signedOut = { headers: sessionHeader(null) };
const down = mock(async () => {
  throw new Error("space host down");
});

describe("GET /responses", () => {
  test("returns 403 when no session", async () => {
    assert.strictEqual((await makeApp().request("/responses", signedOut)).status, 403);
  });

  test("returns the signed-in user's own responses", async () => {
    const list = mock(async () => [ANSWER]);
    const res = await makeApp({ list }).request("/responses", signedIn);
    assert.deepStrictEqual(await res.json(), { available: true, responses: [ANSWER] });
    assert.deepStrictEqual(list.mock.calls as unknown[], [["did:foo"]]);
  });

  test("reads as available when the user has a space and no responses", async () => {
    const res = await makeApp({ list: async () => [] }).request("/responses", signedIn);
    assert.deepStrictEqual(await res.json(), { available: true, responses: [] });
  });

  test("reads as unavailable for a user with no space", async () => {
    const res = await makeApp({ list: async () => undefined }).request("/responses", signedIn);
    assert.deepStrictEqual(await res.json(), { available: false, responses: [] });
  });

  test("reads as unavailable when spaces are not configured", async () => {
    const res = await makeApp().request("/responses", signedIn);
    assert.deepStrictEqual(await res.json(), { available: false, responses: [] });
  });

  test("returns 500 and RESPONSES_FETCH_FAILED when the space cannot be read", async () => {
    const res = await makeApp({ list: down }).request("/responses", signedIn);
    assert.strictEqual(res.status, 500);
    assert.strictEqual((await res.json()).error, "RESPONSES_FETCH_FAILED");
  });
});

describe("POST /responses/:rkey/pin", () => {
  const pin = (init: { headers: any }, body: unknown = { pinned: true }) => ({
    method: "POST",
    headers: { ...init.headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  test("returns 403 when no session", async () => {
    const res = await makeApp().request("/responses/3kpost/pin", pin(signedOut));
    assert.strictEqual(res.status, 403);
  });

  test("pins one of the signed-in user's own responses", async () => {
    const setPinned = mock(async () => {});
    const res = await makeApp({ setPinned }).request("/responses/3kpost/pin", pin(signedIn));
    assert.deepStrictEqual(await res.json(), { success: true });
    assert.deepStrictEqual(setPinned.mock.calls as unknown[], [["did:foo", "3kpost", true]]);
  });

  test("rejects a body that does not say whether to pin", async () => {
    const res = await makeApp().request("/responses/3kpost/pin", pin(signedIn, {}));
    assert.strictEqual(res.status, 400);
  });

  test("returns 500 and RESPONSE_PIN_FAILED when the space cannot be written", async () => {
    const res = await makeApp({ setPinned: down }).request("/responses/3kpost/pin", pin(signedIn));
    assert.strictEqual(res.status, 500);
    assert.strictEqual((await res.json()).error, "RESPONSE_PIN_FAILED");
  });
});

describe("DELETE /responses/:rkey", () => {
  const remove = (init: { headers: any }) => ({ method: "DELETE", ...init });

  test("returns 403 when no session", async () => {
    const res = await makeApp().request("/responses/3kpost", remove(signedOut));
    assert.strictEqual(res.status, 403);
  });

  test("removes from the signed-in user's own responses", async () => {
    const removed = mock(async () => {});
    const res = await makeApp({ remove: removed }).request("/responses/3kpost", remove(signedIn));
    assert.deepStrictEqual(await res.json(), { success: true });
    assert.deepStrictEqual(removed.mock.calls as unknown[], [["did:foo", "3kpost"]]);
  });

  test("returns 500 and RESPONSE_REMOVE_FAILED when the space cannot be written", async () => {
    const res = await makeApp({ remove: down }).request("/responses/3kpost", remove(signedIn));
    assert.strictEqual(res.status, 500);
    assert.strictEqual((await res.json()).error, "RESPONSE_REMOVE_FAILED");
  });
});
