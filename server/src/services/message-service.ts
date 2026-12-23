/* v8 ignore start */
import { AppBskyEmbedImages, AppBskyFeedPost, RichText, Agent } from "@atproto/api";
import { Logger } from "pino";

import { type Database } from "../database/db";
import { errorMessage } from "../lib/errors";
import { getServerMessages } from "../lib/i18n";
import { findProfanity } from "../lib/profanity";
import type { ProfanityMatch } from "../lib/profanity";
import {
  deleteLegacyRecords,
  listLegacyRecords,
  type LegacyRecordError,
  type LegacyRecordEntry,
} from "../lib/legacy-records";
import { KyselyDrainMarker, type DrainMarker } from "./inbox-drain-marker";
import { withRetry } from "../lib/retry";
import { ids } from "../lexicon/lexicons";
import { validateRecord } from "../lexicon/types/app/navyfragen/message";
import { fromDbBoolean } from "../lib/db-boolean";
import { imageGenerator } from "../lib/image-generator";
import { readImageTheme } from "./image-theme";
import { KyselyInboxStore, type InboxStore, type Message } from "./inbox-store";
import type { RenderedQuestionImage } from "./render-service";

export type { Message } from "./inbox-store";

export interface ProfileResolver {
  resolveDidToHandle(did: string): Promise<string | undefined>;
}

interface ImportOutcome {
  count: number;
  errors: LegacyRecordError[];
}

export interface LegacyMoveOutcome {
  imported: number;
  deleted: number;
  errors: LegacyRecordError[];
}

/**
 * The `sendMessage`/`deleteMessage` rejections a route maps to a status and
 * error code, so the route never echoes exception text to the caller.
 *
 * @see [message-controller.test.ts](../tests/message-controller.test.ts) —
 * one test per sentinel, pinning the status and code it maps to.
 */
export const RECIPIENT_NOT_FOUND = "Recipient not found (user profile does not exist)";
export const INBOX_CLOSED = "This inbox is closed and not accepting new messages";
export const MESSAGE_NOT_FOUND = "Message not found";

export class MessageService {
  constructor(
    private db: Database,
    private resolver: ProfileResolver,
    private logger: Logger,
    private inbox: InboxStore = new KyselyInboxStore(db),
    private drained: DrainMarker = new KyselyDrainMarker(db)
  ) {}
  /* v8 ignore stop */

  private async userProfileExists(did: string): Promise<boolean> {
    const row = await this.db
      .selectFrom("user_profile")
      .select("did")
      .where("did", "=", did)
      .executeTakeFirst();
    return Boolean(row);
  }

  private async readIntakeSettings(recipient: string) {
    return await this.db
      .selectFrom("user_settings")
      .select(["inboxEnabled", "profanityFilterEnabled"])
      .where("did", "=", recipient)
      .executeTakeFirst();
  }

  async getMessages(recipient: string): Promise<Message[]> {
    try {
      if (!(await this.userProfileExists(recipient))) {
        throw new Error("User profile does not exist");
      }
      return await this.inbox.list(recipient);
    } catch (err) {
      this.logger.error({ err, recipient }, "Failed to fetch messages");
      throw new Error("Failed to fetch messages", { cause: err });
    }
  }

  /**
   * Seeded once in the user's `uiLocale` at that moment; content, never
   * retranslated or re-seeded.
   * @see [message-service.test.ts](../tests/message-service.test.ts) — "keeps
   * a message seeded under one locale after the owner switches uiLocale".
   */
  async addExampleMessages(recipient: string, uiLocale?: string | null): Promise<Message[]> {
    try {
      const now = new Date();
      const exampleQuestions = getServerMessages(uiLocale).exampleQuestions;
      const examples = exampleQuestions.map((message, i) => ({
        tid: `example-${i + 1}-${Date.now()}`,
        message,
        createdAt: new Date(now.getTime() + i * 1000).toISOString(),
      }));

      await this.inbox.putIgnoringDuplicates(recipient, examples);

      return await this.getMessages(recipient);
    } catch (err) {
      this.logger.error({ err, recipient }, "Failed to add example messages");
      throw new Error("Failed to add example messages", { cause: err });
    }
  }

  async sendMessage(recipient: string, message: string): Promise<{ success: boolean }> {
    try {
      if (!(await this.userProfileExists(recipient))) {
        throw new Error(RECIPIENT_NOT_FOUND);
      }

      const intakeSettings = await this.readIntakeSettings(recipient);

      if (intakeSettings && !intakeSettings.inboxEnabled) {
        throw new Error(INBOX_CLOSED);
      }

      const flagged = intakeSettings?.profanityFilterEnabled ? findProfanity(message) : null;
      if (flagged) {
        return this.dropWithoutTellingSender(recipient, flagged);
      }

      const tid = `anon-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      await this.inbox.putIgnoringDuplicates(recipient, [
        { tid, message, createdAt: new Date().toISOString() },
      ]);

      this.logger.debug({ recipient, tid }, "Message saved to DB");
      return { success: true };
    } catch (err) {
      this.logger.error({ err, recipient }, "Failed to send message");
      throw new Error(errorMessage(err) || "Failed to send message", { cause: err });
    }
  }

  /**
   * @see [message-service.test.ts](../tests/message-service.test.ts) — pins that
   * a flagged message still answers success and is never inserted, so a sender
   * cannot probe the filter.
   */
  private dropWithoutTellingSender(
    recipient: string,
    flagged: ProfanityMatch
  ): { success: boolean } {
    this.logger.info(
      { recipient, flaggedWord: flagged.word, flaggedLanguage: flagged.language },
      "Message silently dropped (profanity filter)"
    );
    return { success: true };
  }

  /**
   * Looks only in the caller's own inbox, so another user's question reads as
   * not found rather than revealing that it exists.
   * @see [message-service.test.ts](../tests/message-service.test.ts) — "deleteMessage
   * deletes a question from the caller's own inbox" and "deleteMessage reports
   * another user's question as not found and leaves it".
   */
  async deleteMessage(tid: string, userDid: string, agent: Agent): Promise<{ success: boolean }> {
    try {
      if (!(await this.inbox.find(userDid, tid))) {
        throw new Error(MESSAGE_NOT_FOUND);
      }

      await this.inbox.remove(userDid, tid);
      this.deletePdsRecordInBackground(tid, userDid, agent);

      return { success: true };
    } catch (err) {
      this.logger.error({ err, tid, userDid }, "Failed to delete message");
      throw new Error(errorMessage(err) || "Failed to delete message", { cause: err });
    }
  }

  private deletePdsRecordInBackground(tid: string, userDid: string, agent: Agent): void {
    agent.com.atproto.repo
      .deleteRecord({
        repo: userDid,
        collection: ids.AppNavyfragenMessage,
        rkey: tid,
      })
      .catch((err) => {
        this.logger.error({ err, tid }, "Background PDS delete failed");
      });
  }

  private async toRichTextFields(text: string, agent: Agent) {
    const richText = new RichText({ text });
    await richText.detectFacets(agent);
    return { text: richText.text, facets: richText.facets || [] };
  }

  private async resolveReplyReference(
    replyTo: { uri: string },
    agent: Agent
  ): Promise<AppBskyFeedPost.Record["reply"]> {
    const uriParts = replyTo.uri.match(/^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/);
    if (!uriParts) throw new Error("Invalid parent post URI");
    const [, repo, collection, rkey] = uriParts;
    const parentRecord = await withRetry(
      () => agent.com.atproto.repo.getRecord({ repo, collection, rkey }),
      this.logger,
      { repo, collection, rkey, op: "getRecord" }
    );
    if (!parentRecord.data.cid) throw new Error("Could not resolve CID for parent post");
    return {
      root: { uri: replyTo.uri, cid: parentRecord.data.cid },
      parent: { uri: replyTo.uri, cid: parentRecord.data.cid },
    };
  }

  private async renderQuestionImage(
    question: string,
    did: string,
    handle: string | undefined
  ): Promise<RenderedQuestionImage> {
    const theme = await readImageTheme(this.db, did);
    const { imageBlob, imageAltText, width, height } = await imageGenerator.generateQuestionImage(
      question,
      this.logger,
      handle,
      theme
    );

    if (!imageBlob) {
      throw new Error(
        "Image generation failed — the image service may still be starting up. Please try again in a moment."
      );
    }
    return { imageBlob, imageAltText, width, height };
  }

  private async buildQuestionImageEmbed(
    image: RenderedQuestionImage,
    agent: Agent
  ): Promise<AppBskyFeedPost.Record["embed"]> {
    const uploadedImage = await agent.uploadBlob(image.imageBlob, { encoding: "image/png" });
    const imageEmbed: AppBskyEmbedImages.Image = {
      image: uploadedImage.data.blob,
      alt: image.imageAltText || "Image of the anonymous question",
    };
    if (image.width && image.height) {
      imageEmbed.aspectRatio = { width: image.width, height: image.height };
    }
    return { $type: "app.bsky.embed.images", images: [imageEmbed] };
  }

  async warmImageService(): Promise<void> {
    await imageGenerator.warmImageService(this.logger);
  }

  private async resolveBskyWebUrl(postUri: string, agent: Agent): Promise<string | undefined> {
    const match = postUri.match(/^at:\/\/(.+?)\/app\.bsky\.feed\.post\/(.+)$/);
    if (!match) return undefined;

    const [, authorDid, rkey] = match;
    const profileHandle = await agent.app.bsky.actor
      .getProfile({ actor: authorDid })
      .then((res) => res?.data?.handle)
      .catch(() => undefined);

    return `https://bsky.app/profile/${profileHandle || authorDid}/post/${encodeURIComponent(rkey)}`;
  }

  async respondToMessage(
    tid: string,
    did: string,
    recipient: string,
    original: string,
    response: string,
    includeQuestionAsImage: boolean,
    agent: Agent,
    replyTo?: { uri: string; cid?: string },
    /** A claimed render; when present the image service is not called. */
    preRendered?: RenderedQuestionImage
  ): Promise<{ success: boolean; uri: string; cid: string; link?: string }> {
    try {
      const handle = await this.resolver.resolveDidToHandle(did);

      const postRecord: Partial<AppBskyFeedPost.Record> = {
        ...(await this.toRichTextFields(response, agent)),
        createdAt: new Date().toISOString(),
      };

      if (replyTo) {
        postRecord.reply = await this.resolveReplyReference(replyTo, agent);
      }

      if (includeQuestionAsImage) {
        const image = preRendered ?? (await this.renderQuestionImage(original, did, handle));
        postRecord.embed = await this.buildQuestionImageEmbed(image, agent);
      } else {
        Object.assign(
          postRecord,
          await this.toRichTextFields(`${response}\n\nAnon asked via 🔷💬📩: "${original}"`, agent)
        );
      }

      const posted = await agent.post(postRecord);
      this.logger.debug({ tid, did, uri: posted.uri }, "Response posted to Bluesky");

      return {
        success: true,
        uri: posted.uri,
        cid: posted.cid,
        link: await this.resolveBskyWebUrl(posted.uri, agent),
      };
    } catch (err) {
      this.logger.error({ err, tid, did }, "Error while trying to post response to Bluesky");
      throw new Error(errorMessage(err) || "Failed to post to Bluesky", { cause: err });
    }
  }

  private async deleteAllPdsMessages(userDid: string, agent: Agent): Promise<void> {
    try {
      const messageRows = await this.inbox.list(userDid);

      if (messageRows.length === 0) {
        this.logger.info({ did: userDid }, "No messages found for deletion in PDS");
      }

      for (const { tid } of messageRows) {
        await agent.com.atproto.repo.deleteRecord({
          repo: userDid,
          collection: ids.AppNavyfragenMessage,
          rkey: tid,
        });
      }

      this.logger.info({ did: userDid }, "Successfully deleted all messages from PDS");
    } catch (err) {
      this.logger.error({ err, did: userDid }, "Failed to delete messages from PDS");
      throw new Error("Failed to delete messages from PDS, but data deleted in the DB", {
        cause: err,
      });
    }
  }

  private async deleteProfileAndSettingsAtomically(userDid: string): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom("user_profile").where("did", "=", userDid).execute();
      await trx.deleteFrom("user_settings").where("did", "=", userDid).execute();
    });
  }

  /**
   * The inbox is cleared before the profile so a partial failure stays retryable.
   * @see [message-service.test.ts](../tests/message-service.test.ts) — "deleteUserData
   * clears the inbox before the profile" and "deleteUserData keeps the profile
   * when clearing the inbox fails".
   */
  async deleteUserData(userDid: string, agent: Agent): Promise<{ success: boolean }> {
    try {
      // Outside the transaction so network calls never hold a DB connection.
      await this.deleteAllPdsMessages(userDid, agent);
      await this.inbox.clear(userDid);
      await this.deleteProfileAndSettingsAtomically(userDid);

      return { success: true };
    } catch (err) {
      this.logger.error({ err, did: userDid }, "Failed to delete user data");
      throw new Error("Failed to delete user data", { cause: err });
    }
  }

  /**
   * Records are filed under the syncing user, never the recipient they name.
   * The table's `tid` is unique across recipients and a conflicting insert does
   * nothing, so each import is read back before it counts.
   * @see [message-service.test.ts](../tests/message-service.test.ts) —
   * "moveLegacyRecordsToInbox files a record naming another recipient under the
   * syncing user" and "moveLegacyRecordsToInbox keeps a record whose tid another
   * recipient holds".
   */
  private async importMissing(
    userDid: string,
    records: LegacyRecordEntry[],
    localMessages: Message[]
  ): Promise<ImportOutcome> {
    const localTids = new Set(localMessages.map((m) => m.tid));
    const outcome: ImportOutcome = { count: 0, errors: [] };

    for (const record of records) {
      if (localTids.has(record.rkey)) continue;

      try {
        await this.inbox.putIgnoringDuplicates(userDid, [
          { tid: record.rkey, message: record.value.message, createdAt: record.value.createdAt },
        ]);
        if (!(await this.inbox.find(userDid, record.rkey))) {
          throw new Error("Another inbox already holds this tid");
        }
        outcome.count++;
      } catch (err: unknown) {
        outcome.errors.push({
          rkey: record.rkey,
          error: errorMessage(err) || "Unknown error during DB import",
        });
      }
    }
    return outcome;
  }

  private async turnedPdsSyncOff(userDid: string): Promise<boolean> {
    const row = await this.db
      .selectFrom("user_settings")
      .select("pdsSyncEnabled")
      .where("did", "=", userDid)
      .executeTakeFirst();
    return !fromDbBoolean(row?.pdsSyncEnabled, true);
  }

  /**
   * The fallback for a user without an inbox space: their public
   * `app.navyfragen.message` records move into the inbox and are deleted from
   * the PDS. A record that failed to import stays on the PDS for the next
   * sign-in. So does one that fails validation: a space rejects it too, so
   * importing it would block the user's later drain. For a user who had turned
   * sync off, a record the inbox lacks is a question they deleted, so it is not
   * imported. A drained user is left to the space drain, which moves the same
   * records into the space.
   * @see [message-service.test.ts](../tests/message-service.test.ts) —
   * "moveLegacyRecordsToInbox keeps a record whose import failed",
   * "moveLegacyRecordsToInbox keeps and reports a record that fails validation",
   * "moveLegacyRecordsToInbox does not bring back a question deleted with sync
   * off" and "moveLegacyRecordsToInbox leaves the PDS alone for a drained user".
   */
  async moveLegacyRecordsToInbox(userDid: string, agent: Agent): Promise<LegacyMoveOutcome> {
    try {
      if (await this.drained.isDrained(userDid)) {
        return { imported: 0, deleted: 0, errors: [] };
      }
      const legacy = await listLegacyRecords(userDid, agent, this.logger);
      const valid = legacy.filter((r) => validateRecord(r.value).success);
      const skipped = legacy
        .filter((r) => !valid.includes(r))
        .map(({ rkey }) => ({ rkey, error: "Record does not match the lexicon" }));
      const imported = (await this.turnedPdsSyncOff(userDid))
        ? { count: 0, errors: [] }
        : await this.importMissing(userDid, valid, await this.inbox.list(userDid));
      const failedImports = new Set(imported.errors.map((e) => e.rkey));
      const inInbox = valid.filter((r) => !failedImports.has(r.rkey));
      const deleteErrors = await deleteLegacyRecords(inInbox, userDid, agent);
      const errors = [...skipped, ...imported.errors, ...deleteErrors];
      const deleted = inInbox.length - deleteErrors.length;

      this.logger.info(
        {
          did: userDid,
          imported: imported.count,
          deleted,
          skipped: skipped.map((r) => r.rkey),
          errorCount: errors.length,
        },
        "Legacy PDS records moved to the inbox"
      );
      return { imported: imported.count, deleted, errors };
    } catch (err: unknown) {
      this.logger.error({ err, did: userDid }, "Failed to move legacy PDS records to the inbox");
      throw new Error("Failed to move legacy PDS records to the inbox", { cause: err });
    }
  }
  /* v8 ignore next 1 */
}
