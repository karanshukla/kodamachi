import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchPostStats } from "../api/postStatsService";

const uri = (n: number) => `at://did:plc:alice/app.bsky.feed.post/${n}`;
const fetchMock = vi.fn();

const requestedUris = (call: number) =>
  new URL(fetchMock.mock.calls[call][0]).searchParams.getAll("uris");

describe("fetchPostStats", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockImplementation(async () => Response.json({ posts: [] }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keys the counts by post, and leaves out a post Bluesky does not return", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ posts: [{ uri: uri(1), likeCount: 4, repostCount: 1, replyCount: 2 }] })
    );
    expect(await fetchPostStats([uri(1), uri(2)])).toEqual({
      [uri(1)]: { likes: 4, reposts: 1, replies: 2 },
    });
  });

  it("reads a count Bluesky omits as zero", async () => {
    fetchMock.mockResolvedValue(Response.json({ posts: [{ uri: uri(1) }] }));
    expect(await fetchPostStats([uri(1)])).toEqual({
      [uri(1)]: { likes: 0, reposts: 0, replies: 0 },
    });
  });

  it("asks for at most 25 posts at a time", async () => {
    const uris = Array.from({ length: 26 }, (_, n) => uri(n));
    await fetchPostStats(uris);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(requestedUris(0)).toEqual(uris.slice(0, 25));
    expect(requestedUris(1)).toEqual([uris[25]]);
  });

  it("fails when Bluesky refuses the request", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 502 }));
    await expect(fetchPostStats([uri(1)])).rejects.toThrow("502");
  });
});
