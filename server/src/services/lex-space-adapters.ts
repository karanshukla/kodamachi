import { createDidResolver } from "@atproto-labs/did-resolver";
import { createSafeFetch } from "@atproto-labs/fetch-node";
import { Client } from "@atproto/lex-client";
import { PasswordSession } from "@atproto/lex-password-session";
import type { AtUriString, DatetimeString } from "@atproto/lex-schema";
import {
  MemberspacePolicyManager,
  SpaceClient,
  SpaceManager,
  listSpaces,
  memberspace,
  type SpaceRefString,
} from "@atproto/lex-space";
import type { OAuthClient } from "@atproto/oauth-client-node";
import type { Logger } from "pino";

import { type Database } from "../database/db";
import * as inbox from "../space-lexicon/app/kodamachi/inbox";
import * as answer from "../space-lexicon/app/kodamachi/inbox/answer";
import * as question from "../space-lexicon/app/kodamachi/inbox/question";
import type { Answer, OpenAnswerRepo } from "./answer-history";
import { BotSession, createInboxSpaces, type InboxSpaces } from "./inbox-spaces";
import type { SpaceApi } from "./inbox-space-provisioner";
import type { Question } from "./inbox-store";
import type { OpenQuestionRepo, SpaceOptions } from "./space-inbox-store";

/**
 * Every call into `@atproto/lex-space` and the network lives here, behind the
 * seams the rest of the inbox-space code is unit-tested through. Excluded from
 * coverage; see docs/testing-notes.md for how it is exercised instead.
 */

export function defaultSpaceOptions(): SpaceOptions {
  // The defaults (512 kB, 10 s) are too tight to pull a whole inbox.
  const safe = createSafeFetch({ responseMaxSize: 64 * 1024 * 1024, timeout: 60_000 });
  // lex-rpc asks to follow redirects by default; XRPC never needs to, so refuse them.
  const safeFetch = (input: RequestInfo | URL, init?: RequestInit) =>
    safe(input, { ...init, redirect: init?.redirect === "manual" ? "manual" : "error" });
  return {
    safeFetch: safeFetch as typeof globalThis.fetch,
    didResolver: createDidResolver({ fetch: safe, safeFetch: safe }),
  };
}

/**
 * Records that fail the space type's schema, or sit under the wrong collection,
 * are skipped, as legacy records failing their lexicon are.
 */
export function openSpaceQuestionRepo(options: SpaceOptions): OpenQuestionRepo {
  return (uri, agent) => {
    const space = SpaceClient.openSpace(inbox, uri, { ...options, agent });
    return {
      async list() {
        const questions: Question[] = [];
        for await (const record of space.listAll(question.$type)) {
          if (!record.valid) continue;
          const { message, createdAt } = record.value;
          questions.push({ tid: record.rkey, message, createdAt });
        }
        return questions;
      },
      async put({ tid, message, createdAt }) {
        const value = question.$build({ message, createdAt: createdAt as DatetimeString });
        await space.put(value, { rkey: tid });
      },
      async delete(tid) {
        await space.delete(question.$type, { rkey: tid });
      },
      async clear() {
        await space.clearRecords();
      },
    };
  };
}

export function openSpaceAnswerRepo(options: SpaceOptions): OpenAnswerRepo {
  return (uri, agent) => {
    const space = SpaceClient.openSpace(inbox, uri, { ...options, agent });
    return {
      async list() {
        const answers: Answer[] = [];
        for await (const record of space.listAll(answer.$type)) {
          if (!record.valid) continue;
          const { question, answer: text, post, createdAt, pinned } = record.value;
          answers.push({ rkey: record.rkey, question, answer: text, post, createdAt, pinned });
        }
        return answers;
      },
      async put({ rkey, question, answer: text, post, createdAt, pinned }) {
        const value = answer.$build({
          question,
          answer: text,
          post: post as AtUriString,
          createdAt: createdAt as DatetimeString,
          ...(pinned && { pinned }),
        });
        await space.put(value, { rkey });
      },
      async delete(rkey) {
        await space.delete(answer.$type, { rkey });
      },
    };
  };
}

export function lexSpaceApi(options: SpaceOptions): SpaceApi {
  return {
    async findExisting(agent, recipient) {
      const { spaces } = await new Client(agent).call(listSpaces, {
        spaceDid: recipient as `did:${string}:${string}`,
        spaceType: inbox.$spaceType,
      });
      return spaces[0]?.space;
    },
    async create(agent) {
      const policy = memberspace.policy.$build({});
      const space = await SpaceClient.createSpace(agent, inbox, { policy }, options);
      return space.uri.toString() as SpaceRefString;
    },
    async addWriter(agent, space, did) {
      const manager = await SpaceManager.open(agent, space, {
        policies: [MemberspacePolicyManager],
      });
      await manager.putMembers([
        { did: did as `did:${string}:${string}`, read: false, write: true },
      ]);
    },
  };
}

export interface SpacesBotConfig {
  service: string;
  identifier: string;
  password: string;
}

/** The production wiring: OAuth sessions for recipients, a password session for the bot. */
export function createLexInboxSpaces(
  db: Database,
  oauthClient: OAuthClient,
  logger: Logger,
  bot: SpacesBotConfig,
  options: SpaceOptions = defaultSpaceOptions()
): InboxSpaces {
  // The bot signs in with its full password: space methods refuse app passwords.
  const botSession = new BotSession(() => PasswordSession.login(bot));
  return createInboxSpaces(db, logger, {
    restore: (did) => oauthClient.restore(did),
    bot: () => botSession.agent(),
    openRepo: openSpaceQuestionRepo(options),
    openAnswers: openSpaceAnswerRepo(options),
    spaceApi: lexSpaceApi(options),
  });
}
