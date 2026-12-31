import assert from "node:assert";
import type { LookupFunction } from "node:net";
import { afterAll, beforeAll, describe, it, mock } from "bun:test";

import { createSafeFetch, createUnicastFetch } from "@atproto-labs/fetch-node";

import * as inbox from "../space-lexicon/app/kodamachi/inbox";
import {
  defaultSpaceOptions,
  lexSpaceApi,
  openSpaceQuestionRepo,
} from "../services/lex-space-adapters";

/** What the patched `@atproto-labs/fetch-node` must block on Bun: docs/testing-notes.md. */

const PUBLIC_IP = "93.184.215.14";
const PUBLIC_URL = "https://pds.kodamachi.app/";

const resolvesTo = (...addresses: string[]): LookupFunction =>
  ((_hostname, _options, callback) =>
    callback(
      null,
      addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }))
    )) as LookupFunction;

/** Answers each request in turn, and records what reached the network. */
function network(...responses: Response[]) {
  const sent: Request[] = [];
  const fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(new Request(input, init));
    return responses.shift() ?? new Response("ok");
  });
  return { sent, fetch: fetch as unknown as typeof globalThis.fetch };
}

const redirectTo = (location: string, status = 302) =>
  new Response(null, { status, headers: { location } });

async function rejectionOf(request: Promise<Response>): Promise<string> {
  const error = await request.then(
    () => assert.fail("the request was allowed"),
    (err: Error) => err
  );
  return error.cause instanceof Error ? error.cause.message : error.message;
}

describe("patched fetch-node: what may be fetched", () => {
  it("fetches a name that resolves to a public address", async () => {
    const { fetch, sent } = network();
    const safe = createSafeFetch({ fetch, lookup: resolvesTo(PUBLIC_IP) });
    assert.strictEqual(await (await safe(PUBLIC_URL, { redirect: "error" })).text(), "ok");
    assert.strictEqual(sent.length, 1);
  });

  for (const address of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "::1", "::ffff:10.0.0.1"]) {
    it(`rejects a name that resolves to ${address}`, async () => {
      const { fetch, sent } = network();
      const safe = createSafeFetch({ fetch, lookup: resolvesTo(PUBLIC_IP, address) });
      assert.match(
        await rejectionOf(safe(PUBLIC_URL, { redirect: "error" })),
        /resolved to non-unicast address/
      );
      assert.strictEqual(sent.length, 0);
    });
  }

  for (const host of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "[::1]", "2130706433"]) {
    it(`rejects the literal address ${host}`, async () => {
      const { fetch, sent } = network();
      const safe = createSafeFetch({ fetch });
      assert.match(
        await rejectionOf(safe(`https://${host}/`, { redirect: "error" })),
        /non-unicast address/
      );
      assert.strictEqual(sent.length, 0);
    });
  }

  it("rejects a local name", async () => {
    const { fetch } = network();
    const safe = createSafeFetch({ fetch });
    assert.match(
      await rejectionOf(safe("https://localhost/", { redirect: "error" })),
      /not a public domain/
    );
  });

  it("rejects file:, which Bun's fetch would read", async () => {
    const { fetch, sent } = network();
    const unicast = createUnicastFetch({ fetch });
    assert.match(await rejectionOf(unicast("file:///etc/passwd")), /Forbidden protocol "file:"/);
    assert.strictEqual(sent.length, 0);
  });

  it("rejects a custom dispatcher", async () => {
    const { fetch } = network();
    const unicast = createUnicastFetch({ fetch, lookup: resolvesTo(PUBLIC_IP) });
    const init = { dispatcher: {} } as RequestInit;
    assert.match(await rejectionOf(unicast(PUBLIC_URL, init)), /custom request dispatcher/);
  });

  it("stops waiting for DNS at the timeout", async () => {
    const { fetch } = network();
    const never = (() => {}) as LookupFunction;
    const safe = createSafeFetch({ fetch, lookup: never, timeout: 20 });
    assert.match(await rejectionOf(safe(PUBLIC_URL, { redirect: "error" })), /timeout/);
  });

  it("refuses a transfer guard it cannot enforce", () => {
    assert.throws(() => createSafeFetch({ maxResponsePause: 1000 }), /cannot be enforced on Bun/);
  });
});

describe("patched fetch-node: redirects", () => {
  const follow: RequestInit = { redirect: "follow" };

  it("follows a redirect to another public host", async () => {
    const { fetch, sent } = network(redirectTo("https://other.kodamachi.app/did"));
    const safe = createSafeFetch({ fetch, lookup: resolvesTo(PUBLIC_IP) });
    const response = await safe(PUBLIC_URL, follow);
    assert.strictEqual(sent.at(-1)?.url, "https://other.kodamachi.app/did");
    assert.strictEqual(response.redirected, true);
  });

  for (const [target, reason] of [
    ["https://127.0.0.1/", /non-unicast address/],
    ["https://localhost/", /not a public domain/],
    ["http://other.kodamachi.app/", /Forbidden protocol "http:"/],
    ["https://other.kodamachi.app:8443/", /Custom https: ports not allowed/],
    ["https://example.com/", /Forbidden hostname/],
    ["file:///etc/passwd", /Forbidden protocol "file:"/],
  ] as const) {
    it(`rejects a redirect to ${target}`, async () => {
      const { fetch, sent } = network(redirectTo(target));
      const safe = createSafeFetch({ fetch, lookup: resolvesTo(PUBLIC_IP) });
      assert.match(await rejectionOf(safe(PUBLIC_URL, follow)), reason);
      assert.strictEqual(sent.length, 1);
    });
  }

  it("rejects a redirect to a name that resolves to a private address", async () => {
    const { fetch, sent } = network(redirectTo("https://internal.kodamachi.app/"));
    const lookup = ((hostname, options, callback) =>
      resolvesTo(hostname.startsWith("internal") ? "10.0.0.1" : PUBLIC_IP)(
        hostname,
        options,
        callback
      )) as LookupFunction;
    const safe = createSafeFetch({ fetch, lookup });
    assert.match(await rejectionOf(safe(PUBLIC_URL, follow)), /resolved to non-unicast address/);
    assert.strictEqual(sent.length, 1);
  });

  it("follows a twentieth redirect", async () => {
    const { fetch } = network(...Array.from({ length: 20 }, () => redirectTo("/next")));
    const safe = createSafeFetch({ fetch, lookup: resolvesTo(PUBLIC_IP) });
    assert.strictEqual((await safe(PUBLIC_URL, follow)).status, 200);
  });

  it("rejects a twenty-first", async () => {
    const { fetch } = network(...Array.from({ length: 21 }, () => redirectTo("/next")));
    const safe = createSafeFetch({ fetch, lookup: resolvesTo(PUBLIC_IP) });
    assert.match(await rejectionOf(safe(PUBLIC_URL, follow)), /redirect count exceeded/);
  });
});

/** Over real sockets: OAuth sessions send access tokens through this fetch and follow redirects. */
describe("patched fetch-node: what a redirect carries", () => {
  const echo = async (request: Request) =>
    Response.json({
      method: request.method,
      authorization: request.headers.get("authorization"),
      body: await request.text(),
    });
  const servers: Bun.Server<undefined>[] = [];
  let pds = "";
  let elsewhere = "";

  beforeAll(() => {
    const other = Bun.serve({ port: 0, fetch: echo });
    const first = Bun.serve({
      port: 0,
      fetch(request) {
        const { searchParams } = new URL(request.url);
        const to = searchParams.get("to");
        return to ? redirectTo(to, Number(searchParams.get("status"))) : echo(request);
      },
    });
    servers.push(first, other);
    pds = `http://localhost:${first.port}`;
    elsewhere = `http://localhost:${other.port}`;
  });

  afterAll(async () => {
    await Promise.all(servers.map((server) => server.stop(true)));
  });

  const post = async (status: number, to: string) => {
    const local = createSafeFetch({ ssrfProtection: false });
    const response = await local(`${pds}/?status=${status}&to=${encodeURIComponent(to)}`, {
      method: "POST",
      redirect: "follow",
      headers: { authorization: "DPoP token", "content-type": "application/json" },
      body: "{}",
    });
    return response.json();
  };

  it("keeps the access token on the same origin", async () => {
    assert.deepStrictEqual(await post(307, "/moved"), {
      method: "POST",
      authorization: "DPoP token",
      body: "{}",
    });
  });

  it("drops the access token on another origin", async () => {
    assert.deepStrictEqual(await post(307, elsewhere), {
      method: "POST",
      authorization: null,
      body: "{}",
    });
  });

  it("turns a POST into a GET on a 302", async () => {
    assert.deepStrictEqual(await post(302, "/moved"), {
      method: "GET",
      authorization: "DPoP token",
      body: "",
    });
  });
});

describe("lex-space adapters", () => {
  it("gives lex-space the safe fetch it refuses to open a space without", () => {
    const openRepo = openSpaceQuestionRepo(defaultSpaceOptions());
    const did = "did:plc:z72i7hdynmk6r22z27h6tvur" as const;
    const agent = { did, fetchHandler: async () => new Response() };
    assert.doesNotThrow(() => openRepo(`at:space/${did}/${inbox.$spaceType}/inbox`, agent));
  });

  it("creates a space with the same safe fetch", async () => {
    const did = "did:plc:z72i7hdynmk6r22z27h6tvur" as const;
    const space = `at:space/${did}/${inbox.$spaceType}/inbox`;
    const agent = { did, fetchHandler: async () => Response.json({ space }) };
    assert.strictEqual(await lexSpaceApi(defaultSpaceOptions()).create(agent), space);
  });
});
