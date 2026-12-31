import { keepPreviousData, useQuery } from "@tanstack/react-query";

const GET_POSTS_URL = "https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts";
/** The most URIs one `getPosts` call accepts. */
const MAX_URIS_PER_REQUEST = 25;

export interface PostStats {
  likes: number;
  reposts: number;
  replies: number;
}

interface PostView {
  uri: string;
  likeCount?: number;
  repostCount?: number;
  replyCount?: number;
}

async function fetchPosts(uris: string[]): Promise<PostView[]> {
  const query = new URLSearchParams(uris.map((uri) => ["uris", uri]));
  const response = await fetch(`${GET_POSTS_URL}?${query}`);
  if (!response.ok) throw new Error(`getPosts returned ${response.status}` /* i18n-allow */);
  return ((await response.json()) as { posts: PostView[] }).posts;
}

/** Keyed by post URI. Bluesky leaves out posts it cannot find, so a deleted one has no entry. */
export async function fetchPostStats(uris: string[]): Promise<Record<string, PostStats>> {
  const batches: string[][] = [];
  for (let i = 0; i < uris.length; i += MAX_URIS_PER_REQUEST) {
    batches.push(uris.slice(i, i + MAX_URIS_PER_REQUEST));
  }
  const posts = (await Promise.all(batches.map(fetchPosts))).flat();
  return Object.fromEntries(
    posts.map(({ uri, likeCount = 0, repostCount = 0, replyCount = 0 }) => [
      uri,
      { likes: likeCount, reposts: repostCount, replies: replyCount },
    ])
  );
}

export function usePostStats(uris: string[]) {
  return useQuery({
    queryKey: ["postStats", uris],
    queryFn: () => fetchPostStats(uris),
    enabled: uris.length > 0,
    placeholderData: keepPreviousData,
  });
}
