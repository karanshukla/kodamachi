import { mock } from "bun:test";

import type { Agent } from "@atproto/lex-client";
import type { SpaceRefString } from "@atproto/lex-space";

import type { Answer, AnswerRepo } from "../../services/answer-history";

/** One repo per space and account, as each account has its own repo in each space it writes to. */
export class MemoryAnswerRepos {
  repos = new Map<string, Map<string, Answer>>();

  open = mock((space: SpaceRefString, agent: Agent): AnswerRepo => {
    const key = `${space} ${agent.did ?? ""}`;
    const held = this.repos.get(key) ?? new Map<string, Answer>();
    this.repos.set(key, held);
    return {
      list: async () => [...held.values()],
      put: async (a) => void held.set(a.rkey, a),
      delete: async (rkey) => void held.delete(rkey),
    };
  });

  rkeys(space: SpaceRefString, did = ""): string[] {
    return [...(this.repos.get(`${space} ${did}`)?.keys() ?? [])];
  }
}
