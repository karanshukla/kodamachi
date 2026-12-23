import assert from "node:assert";
import { test, describe, beforeEach, afterEach, mock } from "bun:test";

import { type Agent } from "@atproto/api";
import { type Logger } from "pino";

import { type Database } from "../database/db";
import { imageGenerator } from "../lib/image-generator";
import type { ImageGenerationResult } from "../lib/image-generator";
import { getServerMessages } from "../lib/i18n";
import type { InboxStore } from "../services/inbox-store";
import { MessageService, type Message, type ProfileResolver } from "../services/message-service";
import { MemoryDrainMarker } from "./helpers/memory-drain-marker";
import { MemoryInboxStore } from "./helpers/memory-inbox-store";

describe("MessageService", () => {
  let mockDb: any;
  let mockResolver: ProfileResolver;
  let mockLogger: Logger;
  let mockAgent: any;
  let messageService: MessageService;
  let lastInsertValues: any;
  let mockSelectBuilder: any;
  let mockInsertBuilder: any;
  let mockDeleteBuilder: any;
  let pdsSyncEnabled: number;

  function makeLoggerMock(): Logger {
    return {
      info: mock(() => {}),
      error: mock(() => {}),
      warn: mock(() => {}),
      debug: mock(() => {}),
      fatal: mock(() => {}),
      trace: mock(() => {}),
      child: mock(() => ({}) as Logger),
    } as unknown as Logger;
  }
  function makeSelectBuilder() {
    return {
      select: mock(function (this: any) {
        return this;
      }),
      selectAll: mock(function (this: any) {
        return this;
      }),
      where: mock(function (this: any) {
        return this;
      }),
      orderBy: mock(function (this: any) {
        return this;
      }),
      executeTakeFirst: mock(async () => undefined),
      execute: mock(async () => []),
    };
  }
  function makeInsertBuilder() {
    const builder: any = {
      values: mock(function (this: any, arg: any) {
        lastInsertValues = arg;
        return this;
      }),
      onConflict: mock(function (this: any, cb: any) {
        if (typeof cb === "function") {
          const oc = { column: (_col: string) => ({ doNothing: () => builder }) };
          cb(oc);
        }
        return this;
      }),
      execute: mock(async () => ({})),
    };
    return builder;
  }
  function makeDeleteBuilder() {
    return {
      where: mock(function (this: any) {
        return this;
      }),
      execute: mock(async () => ({})),
    };
  }

  const generateQuestionImageMock = mock(async (): Promise<ImageGenerationResult> => ({
    imageBlob: Buffer.from("mock"),
    imageAltText: "alt",
  }));

  beforeEach(() => {
    imageGenerator.generateQuestionImage = generateQuestionImageMock;
    generateQuestionImageMock.mockClear();
    mockLogger = makeLoggerMock();
    mockResolver = {
      resolveDidToHandle: mock(async (did: string) => did + "-handle"),
    };
    mockSelectBuilder = makeSelectBuilder();
    mockInsertBuilder = makeInsertBuilder();
    mockDeleteBuilder = makeDeleteBuilder();
    lastInsertValues = undefined;
    pdsSyncEnabled = 1;
    mockDb = {
      selectFrom: mock((table: string) => {
        if (table === "user_settings") {
          // One shared row serves both selectAll and select([...]) callers.
          const settingsRow = {
            did: "did:example:user",
            imageTheme: "ocean-breeze",
            inboxEnabled: 1,
            profanityFilterEnabled: 0,
            pdsSyncEnabled,
            customPrompt: null,
            profileCardTheme: null,
            touchpointLocale: null,
            createdAt: new Date().toISOString(),
          };
          const chain: any = {
            executeTakeFirst: mock(async () => settingsRow),
            where: mock(function (this: any) {
              return this;
            }),
          };
          return {
            selectAll: mock(() => chain),
            select: mock(() => chain),
          };
        }
        return mockSelectBuilder;
      }),
      insertInto: mock(() => mockInsertBuilder),
      deleteFrom: mock(() => mockDeleteBuilder),
      // Runs the transaction callback against mockDb so its deleteFrom calls register.
      transaction: mock(() => ({ execute: (cb: any) => cb(mockDb) })),
    };
    Object.values(mockDb).forEach((fn: any) => fn.mockClear?.());
    mockAgent = {
      post: mock(async () => ({ uri: "mock-uri", cid: "mock-cid" })),
      uploadBlob: mock(async () => ({ data: { blob: { ref: "ref" } } })),
      com: {
        atproto: {
          repo: {
            deleteRecord: mock(async () => ({})),
            createRecord: mock(async () => ({
              data: { uri: "uri", cid: "cid" },
            })),
            listRecords: mock(async () => ({
              success: true,
              data: { records: [], cursor: undefined },
            })),
            getRecord: mock(async () => ({
              data: { cid: "parent-cid-123" },
            })),
          },
        },
      },
      app: {
        bsky: {
          actor: {
            getProfile: mock(async () => ({ data: { handle: "handle" } })),
          },
        },
      },
      assertDid: "did:example:user",
    };
    mockAgent.post.mockClear();
    mockAgent.uploadBlob.mockClear();
    mockAgent.com.atproto.repo.deleteRecord.mockClear();
    mockAgent.com.atproto.repo.createRecord.mockClear();
    mockAgent.com.atproto.repo.listRecords.mockClear();
    mockAgent.com.atproto.repo.getRecord.mockClear();
    mockAgent.app.bsky.actor.getProfile.mockClear();
    messageService = new MessageService(mockDb, mockResolver, mockLogger);
  });

  afterEach(() => {
    mock.clearAllMocks();
  });

  test("getMessages returns messages if user exists", async () => {
    const did = "did:foo";
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({ did }));
    const msgs: Message[] = [{ tid: "t", message: "hi", createdAt: "now", recipient: did }];
    mockSelectBuilder.execute.mockImplementationOnce(async () => msgs);
    const result = await messageService.getMessages(did);
    assert.deepStrictEqual(result, msgs);
  });

  test("getMessages throws if user does not exist", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => undefined);
    await assert.rejects(() => messageService.getMessages("did:x"), /Failed to fetch messages/);
    assert.strictEqual((mockLogger.error as any).mock.calls.length, 1);
  });

  test("addExampleMessages adds and returns messages", async () => {
    mockInsertBuilder.execute.mockImplementation(async () => ({}));
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    const msgs: Message[] = [{ tid: "t", message: "hi", createdAt: "now", recipient: "did:foo" }];
    mockSelectBuilder.execute.mockImplementationOnce(async () => msgs);
    const result = await messageService.addExampleMessages("did:foo");
    assert.deepStrictEqual(result, msgs);
    assert.strictEqual(mockDb.insertInto.mock.calls.length, 1);
    assert.strictEqual(Array.isArray(lastInsertValues), true);
    assert.strictEqual((lastInsertValues as any[]).length, 8);
  });

  test("addExampleMessages seeds using the requesting user's uiLocale (#405)", async () => {
    mockInsertBuilder.execute.mockImplementation(async () => ({}));
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    mockSelectBuilder.execute.mockImplementationOnce(async () => []);

    await messageService.addExampleMessages("did:foo", "en");

    const insertedText = (lastInsertValues as any[]).map((row) => row.message);
    assert.deepStrictEqual(insertedText, [...getServerMessages("en").exampleQuestions]);
  });

  test("addExampleMessages falls back to the en catalog for an unrecognized uiLocale", async () => {
    mockInsertBuilder.execute.mockImplementation(async () => ({}));
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    mockSelectBuilder.execute.mockImplementationOnce(async () => []);

    await messageService.addExampleMessages("did:foo", "xx");

    const insertedText = (lastInsertValues as any[]).map((row) => row.message);
    assert.deepStrictEqual(insertedText, [...getServerMessages("en").exampleQuestions]);
  });

  /** Seeded example rows keep their language: reading never touches the i18n catalog. */
  test("keeps a seeded example message in its original locale after the owner changes uiLocale (#405)", async () => {
    mockInsertBuilder.execute.mockImplementation(async () => ({}));
    mockSelectBuilder.executeTakeFirst.mockImplementation(async () => ({
      did: "did:foo",
    }));
    const seeded: Message[] = getServerMessages("en").exampleQuestions.map((message, i) => ({
      tid: `example-${i + 1}-1`,
      message,
      createdAt: "now",
      recipient: "did:foo",
    }));
    mockSelectBuilder.execute.mockImplementationOnce(async () => seeded);

    const seededResult = await messageService.addExampleMessages("did:foo", "en");
    assert.deepStrictEqual(seededResult, seeded);

    mockSelectBuilder.execute.mockImplementationOnce(async () => seeded);
    const reread = await messageService.getMessages("did:foo");
    assert.deepStrictEqual(reread, seeded);
  });

  test("sendMessage inserts and returns success", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    mockInsertBuilder.execute.mockImplementationOnce(async () => ({}));
    const result = await messageService.sendMessage("did:foo", "hi");
    assert.deepStrictEqual(result, { success: true });
    assert.strictEqual(mockDb.insertInto.mock.calls.length, 1);
  });

  test("sendMessage throws if user not found", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => undefined);
    await assert.rejects(() => messageService.sendMessage("did:x", "hi"), /Recipient not found/);
  });

  test("sendMessage is rejected when the recipient's inbox is closed (#177)", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    // The default row has inboxEnabled: 1; swap it to 0 here.
    mockDb.selectFrom = mock((table: string) => {
      if (table === "user_settings") {
        const chain: any = {
          executeTakeFirst: mock(async () => ({
            did: "did:foo",
            imageTheme: "default",
            inboxEnabled: 0,
            profanityFilterEnabled: 0,
            customPrompt: null,
            profileCardTheme: null,
            touchpointLocale: null,
            createdAt: new Date().toISOString(),
          })),
          where: mock(function (this: any) {
            return this;
          }),
        };
        return {
          selectAll: mock(() => chain),
          select: mock(() => chain),
        };
      }
      return mockSelectBuilder;
    });

    await assert.rejects(
      () => messageService.sendMessage("did:foo", "hi"),
      /not accepting new messages/
    );
    assert.strictEqual(mockDb.insertInto.mock.calls.length, 0);
  });

  test("sendMessage silently drops a flagged message when profanity filter is on (#58)", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    mockDb.selectFrom = mock((table: string) => {
      if (table === "user_settings") {
        const chain: any = {
          executeTakeFirst: mock(async () => ({
            did: "did:foo",
            imageTheme: "default",
            inboxEnabled: 1,
            profanityFilterEnabled: 1,
            customPrompt: null,
            profileCardTheme: null,
            touchpointLocale: null,
            createdAt: new Date().toISOString(),
          })),
          where: mock(function (this: any) {
            return this;
          }),
        };
        return {
          selectAll: mock(() => chain),
          select: mock(() => chain),
        };
      }
      return mockSelectBuilder;
    });

    const result = await messageService.sendMessage("did:foo", "you are a fuck");
    assert.deepStrictEqual(result, { success: true });
    assert.strictEqual(mockDb.insertInto.mock.calls.length, 0);
  });

  test("sendMessage accepts a clean message even when profanity filter is on (#58)", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    mockDb.selectFrom = mock((table: string) => {
      if (table === "user_settings") {
        const chain: any = {
          executeTakeFirst: mock(async () => ({
            did: "did:foo",
            imageTheme: "default",
            inboxEnabled: 1,
            profanityFilterEnabled: 1,
            customPrompt: null,
            profileCardTheme: null,
            touchpointLocale: null,
            createdAt: new Date().toISOString(),
          })),
          where: mock(function (this: any) {
            return this;
          }),
        };
        return {
          selectAll: mock(() => chain),
          select: mock(() => chain),
        };
      }
      return mockSelectBuilder;
    });
    mockInsertBuilder.execute.mockImplementationOnce(async () => ({}));

    const result = await messageService.sendMessage("did:foo", "what's your favorite movie?");
    assert.deepStrictEqual(result, { success: true });
    assert.strictEqual(mockDb.insertInto.mock.calls.length, 1);
  });

  test("sendMessage does not screen for profanity when the filter is off", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    mockInsertBuilder.execute.mockImplementationOnce(async () => ({}));

    const result = await messageService.sendMessage("did:foo", "you are a fuck");
    assert.deepStrictEqual(result, { success: true });
    assert.strictEqual(mockDb.insertInto.mock.calls.length, 1);
  });

  test("deleteMessage deletes from DB and fires PDS deletion in background", async () => {
    const tid = "tid";
    const did = "did:foo";
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      tid,
      recipient: did,
    }));
    mockDeleteBuilder.execute.mockImplementationOnce(async () => ({}));
    mockAgent.com.atproto.repo.deleteRecord.mockImplementationOnce(async () => ({}));
    const result = await messageService.deleteMessage(tid, did, mockAgent);
    assert.deepStrictEqual(result, { success: true });
    assert.strictEqual(mockDb.deleteFrom.mock.calls.length, 1);
    assert.strictEqual(mockAgent.com.atproto.repo.deleteRecord.mock.calls.length, 1);
  });

  test("deleteMessage returns success and logs error when background PDS deletion fails", async () => {
    const tid = "tid";
    const did = "did:foo";
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      tid,
      recipient: did,
    }));
    mockDeleteBuilder.execute.mockImplementationOnce(async () => ({}));
    mockAgent.com.atproto.repo.deleteRecord.mockImplementationOnce(async () => {
      throw new Error("PDS unavailable");
    });
    const result = await messageService.deleteMessage(tid, did, mockAgent);
    assert.deepStrictEqual(result, { success: true });
    // flush the background .catch()
    await new Promise((resolve) => setImmediate(resolve));
    assert.strictEqual((mockLogger.error as any).mock.calls.length, 1);
  });

  test("deleteMessage throws if not found", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => undefined);
    await assert.rejects(
      () => messageService.deleteMessage("tid", "did", mockAgent),
      /Message not found/
    );
  });

  test("respondToMessage with image", async () => {
    (mockResolver.resolveDidToHandle as any).mockImplementationOnce(async () => "handle");
    const result = await messageService.respondToMessage(
      "tid",
      "did:example:user",
      "rec",
      "orig",
      "resp",
      true,
      mockAgent
    );
    assert.strictEqual(result.success, true);
    assert.ok(result.uri);
    assert.strictEqual(generateQuestionImageMock.mock.calls.length, 1);
    assert.strictEqual(mockAgent.uploadBlob.mock.calls.length, 1);
    assert.deepStrictEqual((generateQuestionImageMock.mock.calls[0] as any[])[3], "ocean-breeze");
  });

  test("warmImageService delegates to the image generator with the service logger", async () => {
    const warmMock = mock(async () => {});
    const original = imageGenerator.warmImageService;
    imageGenerator.warmImageService = warmMock as any;
    try {
      await messageService.warmImageService();
      assert.strictEqual(warmMock.mock.calls.length, 1);
      assert.strictEqual((warmMock.mock.calls[0] as any[])[0], mockLogger);
    } finally {
      imageGenerator.warmImageService = original;
    }
  });

  test("respondToMessage with text", async () => {
    (mockResolver.resolveDidToHandle as any).mockImplementationOnce(async () => "handle");
    const result = await messageService.respondToMessage(
      "tid",
      "did",
      "rec",
      "orig",
      "resp",
      false,
      mockAgent
    );
    assert.strictEqual(result.success, true);
    assert.ok(result.uri);
    assert.strictEqual(generateQuestionImageMock.mock.calls.length, 0);
  });

  test("deleteUserData deletes all", async () => {
    mockSelectBuilder.execute.mockImplementationOnce(async () => [{ tid: "t1" }, { tid: "t2" }]);
    mockAgent.com.atproto.repo.deleteRecord.mockImplementation(async () => ({}));
    mockDeleteBuilder.execute.mockImplementation(async () => ({}));
    const result = await messageService.deleteUserData("did", mockAgent);
    assert.deepStrictEqual(result, { success: true });
    assert.strictEqual(mockAgent.com.atproto.repo.deleteRecord.mock.calls.length, 2);
    assert.strictEqual(mockDb.deleteFrom.mock.calls.length, 3);
  });

  test("deleteUserData clears the inbox before the profile", async () => {
    mockSelectBuilder.execute.mockImplementationOnce(async () => []);
    mockDeleteBuilder.execute.mockImplementation(async () => ({}));
    await messageService.deleteUserData("did:foo", mockAgent);
    const tables = mockDb.deleteFrom.mock.calls.map(([table]: [string]) => table);
    assert.deepStrictEqual(tables, ["message", "user_profile", "user_settings"]);
  });

  test("deleteUserData keeps the profile when clearing the inbox fails", async () => {
    mockSelectBuilder.execute.mockImplementationOnce(async () => []);
    mockDeleteBuilder.execute.mockImplementationOnce(async () => {
      throw new Error("clear failed");
    });
    await assert.rejects(
      () => messageService.deleteUserData("did:foo", mockAgent),
      /Failed to delete user data/
    );
    assert.strictEqual(mockDb.transaction.mock.calls.length, 0);
  });

  test("reaches inbox messages only through the injected store", async () => {
    const stored: Message[] = [{ tid: "t", message: "hi", createdAt: "now", recipient: "did:foo" }];
    const store = {
      list: mock(async () => stored),
      find: mock(async () => undefined),
      putIgnoringDuplicates: mock(async () => {}),
      remove: mock(async () => {}),
      clear: mock(async () => {}),
    } satisfies InboxStore;
    const service = new MessageService(mockDb, mockResolver, mockLogger, store);
    mockSelectBuilder.executeTakeFirst.mockImplementation(async () => ({ did: "did:foo" }));

    assert.deepStrictEqual(await service.getMessages("did:foo"), stored);
    await service.sendMessage("did:foo", "hello");

    assert.strictEqual(store.putIgnoringDuplicates.mock.calls.length, 1);
    const tables = mockDb.selectFrom.mock.calls.map(([table]: [string]) => table);
    assert.ok(!tables.includes("message"));
    assert.strictEqual(mockDb.insertInto.mock.calls.length, 0);
  });

  test("addExampleMessages throws on db error", async () => {
    mockInsertBuilder.execute.mockImplementationOnce(async () => {
      throw new Error("db error");
    });
    await assert.rejects(
      () => messageService.addExampleMessages("did:foo"),
      /Failed to add example messages/
    );
    assert.strictEqual((mockLogger.error as any).mock.calls.length, 1);
  });

  describe("deleteMessage looks only in the caller's own inbox", () => {
    const question = { tid: "tid", message: "hi", createdAt: "2026-09-01T00:00:00.000Z" };
    let store: MemoryInboxStore;
    let service: MessageService;

    beforeEach(() => {
      store = new MemoryInboxStore();
      service = new MessageService(mockDb, mockResolver, mockLogger, store);
    });

    test("deleteMessage deletes a question from the caller's own inbox", async () => {
      store.seed("did:foo", question);

      await service.deleteMessage("tid", "did:foo", mockAgent);

      assert.deepStrictEqual(store.tids("did:foo"), []);
    });

    test("deleteMessage reports another user's question as not found and leaves it", async () => {
      store.seed("did:other", question);

      await assert.rejects(
        () => service.deleteMessage("tid", "did:foo", mockAgent),
        /Message not found/
      );

      assert.deepStrictEqual(store.tids("did:other"), ["tid"]);
      assert.strictEqual(mockAgent.com.atproto.repo.deleteRecord.mock.calls.length, 0);
    });
  });

  describe("moveLegacyRecordsToInbox", () => {
    let store: MemoryInboxStore;
    let marker: MemoryDrainMarker;
    let service: MessageService;

    const legacy = (rkey: string, value: Record<string, unknown> = {}) => ({
      uri: `at://did:foo/app.navyfragen.message/${rkey}`,
      value: {
        $type: "app.navyfragen.message",
        message: `question ${rkey}`,
        createdAt: "2026-09-01T00:00:00.000Z",
        recipient: "did:plc:foo",
        ...value,
      },
    });
    const onPds = (...records: ReturnType<typeof legacy>[]) =>
      mockAgent.com.atproto.repo.listRecords.mockImplementationOnce(async () => ({
        success: true,
        data: { records, cursor: undefined },
      }));
    const deletedRkeys = () =>
      mockAgent.com.atproto.repo.deleteRecord.mock.calls.map(
        ([args]: [{ rkey: string }]) => args.rkey
      );

    beforeEach(() => {
      store = new MemoryInboxStore();
      marker = new MemoryDrainMarker();
      service = new MessageService(mockDb, mockResolver, mockLogger, store, marker);
    });

    test("moveLegacyRecordsToInbox imports a record the inbox lacks and deletes it", async () => {
      onPds(legacy("a"));

      const result = await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(result, { imported: 1, deleted: 1, errors: [] });
      assert.deepStrictEqual(store.tids("did:foo"), ["a"]);
      assert.deepStrictEqual(deletedRkeys(), ["a"]);
    });

    test("moveLegacyRecordsToInbox deletes a record the inbox already holds", async () => {
      store.seed("did:foo", { tid: "a", message: "hi", createdAt: "now" });
      onPds(legacy("a"));

      const result = await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(result, { imported: 0, deleted: 1, errors: [] });
      assert.strictEqual(store.putCalls.length, 0);
      assert.deepStrictEqual(deletedRkeys(), ["a"]);
    });

    test("moveLegacyRecordsToInbox keeps a record whose import failed", async () => {
      store.putIgnoringDuplicates = async () => {
        throw new Error("write failed");
      };
      onPds(legacy("a"));

      const result = await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(result, {
        imported: 0,
        deleted: 0,
        errors: [{ rkey: "a", error: "write failed" }],
      });
      assert.deepStrictEqual(deletedRkeys(), []);
    });

    test("moveLegacyRecordsToInbox keeps a record whose tid another recipient holds", async () => {
      store.putIgnoringDuplicates = async () => {};
      onPds(legacy("a"));

      const result = await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(result, {
        imported: 0,
        deleted: 0,
        errors: [{ rkey: "a", error: "Another inbox already holds this tid" }],
      });
      assert.deepStrictEqual(deletedRkeys(), []);
    });

    test("moveLegacyRecordsToInbox does not bring back a question deleted with sync off", async () => {
      pdsSyncEnabled = 0;
      store.seed("did:foo", { tid: "kept", message: "hi", createdAt: "now" });
      onPds(legacy("kept"), legacy("deleted"));

      const result = await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(result, { imported: 0, deleted: 2, errors: [] });
      assert.deepStrictEqual(store.tids("did:foo"), ["kept"]);
      assert.deepStrictEqual(deletedRkeys(), ["kept", "deleted"]);
    });

    test("moveLegacyRecordsToInbox fails when the inbox cannot be read", async () => {
      store.failing = true;
      onPds(legacy("a"));

      await assert.rejects(
        () => service.moveLegacyRecordsToInbox("did:foo", mockAgent),
        /Failed to move legacy PDS records/
      );
      assert.deepStrictEqual(deletedRkeys(), []);
    });

    test("moveLegacyRecordsToInbox keeps and reports a record that fails validation", async () => {
      // 170 characters, but 510 bytes: the lexicon counts bytes.
      onPds(legacy("bad", { message: "質".repeat(170) }), legacy("good"));

      const result = await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(result, {
        imported: 1,
        deleted: 1,
        errors: [{ rkey: "bad", error: "Record does not match the lexicon" }],
      });
      assert.deepStrictEqual(store.tids("did:foo"), ["good"]);
      assert.deepStrictEqual(deletedRkeys(), ["good"]);
    });

    test("moveLegacyRecordsToInbox reports a failed delete and carries on", async () => {
      onPds(legacy("a"), legacy("b"));
      mockAgent.com.atproto.repo.deleteRecord.mockImplementationOnce(async () => {
        throw new Error("delete failed");
      });

      const result = await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(result, {
        imported: 2,
        deleted: 1,
        errors: [{ rkey: "a", error: "delete failed" }],
      });
      assert.deepStrictEqual(deletedRkeys(), ["a", "b"]);
    });

    test("moveLegacyRecordsToInbox files a record naming another recipient under the syncing user", async () => {
      onPds(legacy("a", { recipient: "did:plc:victim" }));

      await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(store.tids("did:foo"), ["a"]);
      assert.deepStrictEqual(store.tids("did:plc:victim"), []);
    });

    test("moveLegacyRecordsToInbox leaves the PDS alone for a drained user", async () => {
      marker.drained.add("did:foo");

      const result = await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.deepStrictEqual(result, { imported: 0, deleted: 0, errors: [] });
      assert.strictEqual(mockAgent.com.atproto.repo.listRecords.mock.calls.length, 0);
    });

    test("moveLegacyRecordsToInbox never writes to the PDS", async () => {
      store.seed("did:foo", { tid: "table-only", message: "hi", createdAt: "now" });
      onPds();

      await service.moveLegacyRecordsToInbox("did:foo", mockAgent);

      assert.strictEqual(mockAgent.com.atproto.repo.createRecord.mock.calls.length, 0);
    });
  });

  test("respondToMessage throws when image generation returns no blob", async () => {
    generateQuestionImageMock.mockImplementationOnce(async () => ({}));
    await assert.rejects(
      () =>
        messageService.respondToMessage(
          "tid",
          "did:example:user",
          "rec",
          "orig",
          "resp",
          true,
          mockAgent
        ),
      /Image generation failed/
    );
  });

  test("respondToMessage includes aspectRatio when width and height are returned", async () => {
    generateQuestionImageMock.mockImplementationOnce(async () => ({
      imageBlob: Buffer.from("img"),
      imageAltText: "alt",
      width: 800,
      height: 400,
    }));
    mockAgent.post.mockImplementationOnce(async () => ({
      uri: "at://did:foo/app.bsky.feed.post/rkey1",
    }));
    const result = await messageService.respondToMessage(
      "tid",
      "did:example:user",
      "rec",
      "orig",
      "resp",
      true,
      mockAgent
    );
    assert.strictEqual(result.success, true);
    const postArg = mockAgent.post.mock.calls[0][0];
    assert.ok(postArg.embed.images[0].aspectRatio);
    assert.strictEqual(postArg.embed.images[0].aspectRatio.width, 800);
    assert.strictEqual(postArg.embed.images[0].aspectRatio.height, 400);
  });

  test("respondToMessage uses default alt text when imageAltText is falsy", async () => {
    generateQuestionImageMock.mockImplementationOnce(async () => ({
      imageBlob: Buffer.from("img"),
      imageAltText: "",
    }));
    mockAgent.post.mockImplementationOnce(async () => ({
      uri: "at://did:foo/app.bsky.feed.post/rkey1",
    }));
    const result = await messageService.respondToMessage(
      "tid",
      "did:example:user",
      "rec",
      "orig",
      "resp",
      true,
      mockAgent
    );
    assert.strictEqual(result.success, true);
    const postArg = mockAgent.post.mock.calls[0][0];
    assert.strictEqual(postArg.embed.images[0].alt, "Image of the anonymous question");
  });

  test("respondToMessage falls back to DID in url when getProfile throws", async () => {
    mockAgent.post.mockImplementationOnce(async () => ({
      uri: "at://did:foo/app.bsky.feed.post/rkey1",
    }));
    mockAgent.app.bsky.actor.getProfile.mockImplementationOnce(async () => {
      throw new Error("profile fetch failed");
    });
    const result = await messageService.respondToMessage(
      "tid",
      "did",
      "rec",
      "orig",
      "resp",
      false,
      mockAgent
    );
    assert.strictEqual(result.success, true);
    assert.ok(result.link?.includes("did:foo"));
    assert.ok(result.link?.includes("rkey1"));
  });

  test("respondToMessage uses DID in url when getProfile returns no handle", async () => {
    mockAgent.post.mockImplementationOnce(async () => ({
      uri: "at://did:foo/app.bsky.feed.post/rkey1",
    }));
    mockAgent.app.bsky.actor.getProfile.mockImplementationOnce(async () => ({
      data: { handle: null },
    }));
    const result = await messageService.respondToMessage(
      "tid",
      "did",
      "rec",
      "orig",
      "resp",
      false,
      mockAgent
    );
    assert.strictEqual(result.success, true);
    assert.ok(result.link?.includes("did:foo"));
  });

  test("respondToMessage returns undefined link when URI does not match AT URI pattern", async () => {
    mockAgent.post.mockImplementationOnce(async () => ({
      uri: "not-an-at-uri",
    }));
    const result = await messageService.respondToMessage(
      "tid",
      "did",
      "rec",
      "orig",
      "resp",
      false,
      mockAgent
    );
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.link, undefined);
  });

  test("respondToMessage outer catch rethrows on agent.post failure", async () => {
    mockAgent.post.mockImplementationOnce(async () => {
      throw new Error("post failed");
    });
    await assert.rejects(
      () => messageService.respondToMessage("tid", "did", "rec", "orig", "resp", false, mockAgent),
      /post failed/
    );
  });

  test("deleteUserData logs info and skips PDS deletion when no messages exist", async () => {
    mockSelectBuilder.execute.mockImplementationOnce(async () => []);
    mockDeleteBuilder.execute.mockImplementation(async () => ({}));
    const result = await messageService.deleteUserData("did:empty", mockAgent);
    assert.deepStrictEqual(result, { success: true });
    assert.strictEqual(mockAgent.com.atproto.repo.deleteRecord.mock.calls.length, 0);
    const infoMessages = (mockLogger.info as any).mock.calls.map((c: any) => c[1]);
    assert.ok(infoMessages.some((m: string) => m.includes("No messages found for deletion")));
  });

  test("deleteUserData outer catch rethrows on PDS delete error", async () => {
    mockSelectBuilder.execute.mockImplementationOnce(async () => [{ tid: "t1" }]);
    mockAgent.com.atproto.repo.deleteRecord.mockImplementationOnce(async () => {
      throw new Error("PDS delete failed");
    });
    await assert.rejects(
      () => messageService.deleteUserData("did:foo", mockAgent),
      /Failed to delete user data/
    );
  });

  test("respondToMessage with image uses default theme when user_settings is null", async () => {
    mockDb.selectFrom = mock(() => ({
      selectAll: mock(() => ({
        where: mock(() => ({
          executeTakeFirst: mock(async () => undefined),
        })),
      })),
    }));
    const result = await messageService.respondToMessage(
      "tid",
      "did:example:user",
      "rec",
      "orig",
      "resp",
      true,
      mockAgent
    );
    assert.strictEqual(result.success, true);
    assert.deepStrictEqual((generateQuestionImageMock.mock.calls[0] as any[])[3], "default");
  });

  test("sendMessage uses generic message when err is not an Error instance", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      did: "did:foo",
    }));
    mockInsertBuilder.execute.mockImplementationOnce(async () => {
      throw "string error";
    });
    await assert.rejects(
      () => messageService.sendMessage("did:foo", "hi"),
      /Failed to send message/
    );
  });

  test("respondToMessage uses generic message when err is not an Error instance", async () => {
    mockAgent.post.mockImplementationOnce(async () => {
      throw "non-error thrown";
    });
    await assert.rejects(
      () => messageService.respondToMessage("tid", "did", "rec", "orig", "resp", false, mockAgent),
      /Failed to post to Bluesky/
    );
  });

  test("deleteMessage uses generic fallback message when db.execute throws non-Error", async () => {
    mockSelectBuilder.executeTakeFirst.mockImplementationOnce(async () => ({
      tid: "tid",
      recipient: "did:foo",
    }));
    mockDb.deleteFrom = mock(() => ({
      where: mock(function (this: any) {
        return this;
      }),
      execute: mock(async () => {
        throw "db-non-error";
      }),
    }));
    await assert.rejects(
      () => messageService.deleteMessage("tid", "did:foo", mockAgent),
      /Failed to delete message/
    );
  });

  test("respondToMessage with replyTo sets postRecord.reply from parent CID", async () => {
    (mockResolver.resolveDidToHandle as any).mockImplementationOnce(async () => "handle");
    const replyTo = { uri: "at://did:example:user/app.bsky.feed.post/rkey123", cid: undefined };
    const result = await messageService.respondToMessage(
      "tid",
      "did",
      "rec",
      "orig",
      "resp",
      false,
      mockAgent,
      replyTo
    );
    assert.strictEqual(result.success, true);
    assert.strictEqual(mockAgent.com.atproto.repo.getRecord.mock.calls.length, 1);
    const getRecordArg = (mockAgent.com.atproto.repo.getRecord.mock.calls[0] as any[])[0];
    assert.strictEqual(getRecordArg.repo, "did:example:user");
    assert.strictEqual(getRecordArg.collection, "app.bsky.feed.post");
    assert.strictEqual(getRecordArg.rkey, "rkey123");
  });

  test("respondToMessage with replyTo throws when URI pattern is invalid", async () => {
    (mockResolver.resolveDidToHandle as any).mockImplementationOnce(async () => "handle");
    const replyTo = { uri: "not-a-valid-at-uri" };
    await assert.rejects(
      () =>
        messageService.respondToMessage(
          "tid",
          "did",
          "rec",
          "orig",
          "resp",
          false,
          mockAgent,
          replyTo
        ),
      /Invalid parent post URI/
    );
  });

  test("respondToMessage with replyTo throws when parent record has no CID", async () => {
    (mockResolver.resolveDidToHandle as any).mockImplementationOnce(async () => "handle");
    mockAgent.com.atproto.repo.getRecord.mockImplementationOnce(async () => ({
      data: { cid: undefined },
    }));
    const replyTo = { uri: "at://did:example:user/app.bsky.feed.post/rkey456" };
    await assert.rejects(
      () =>
        messageService.respondToMessage(
          "tid",
          "did",
          "rec",
          "orig",
          "resp",
          false,
          mockAgent,
          replyTo
        ),
      /Could not resolve CID for parent post/
    );
  });
});
