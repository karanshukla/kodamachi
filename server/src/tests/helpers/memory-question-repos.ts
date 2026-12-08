import { mock } from "bun:test";

import type { Agent } from "@atproto/lex-client";
import type { SpaceRefString } from "@atproto/lex-space";

import type { Question } from "../../services/inbox-store";
import type { QuestionRepo } from "../../services/space-inbox-store";

/** One repo per space and account, as each account has its own repo in each space it writes to. */
export class MemoryQuestionRepos {
  repos = new Map<string, Map<string, Question>>();

  open = mock((space: SpaceRefString, agent: Agent): QuestionRepo => {
    const key = `${space} ${agent.did ?? ""}`;
    let repo = this.repos.get(key);
    if (!repo) this.repos.set(key, (repo = new Map()));
    const held = repo;
    return {
      list: async () => [...held.values()],
      put: async (q) => void held.set(q.tid, q),
      delete: async (tid) => void held.delete(tid),
      clear: async () => held.clear(),
    };
  });

  tids(space: SpaceRefString, did = ""): string[] {
    return [...(this.repos.get(`${space} ${did}`)?.keys() ?? [])];
  }
}
