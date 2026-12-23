import assert from "node:assert";
import { describe, it, beforeEach, mock } from "bun:test";

import { SettingsService, UserSettings } from "../services/settings-service";

interface MockDB {
  user_settings: UserSettings;
}

describe("SettingsService", () => {
  const mockLogger = {
    error: mock(),
    info: mock(),
    debug: mock(),
    warn: mock(),
  };

  const mockSelectBuilder = {
    selectAll() {
      return this;
    },
    select(fnOrFields?: any) {
      if (typeof fnOrFields === "function") {
        fnOrFields({ fn: { countAll: () => ({ as: () => ({}) }) } });
      }
      return this;
    },
    where() {
      return this;
    },
    executeTakeFirst: async () => undefined as UserSettings | undefined,
  };

  let lastValuesArg: any;
  const mockInsertBuilder = {
    values(arg: any) {
      lastValuesArg = arg;
      return this;
    },
    execute: async () => ({}),
  };

  let lastSetArg: any;
  const mockUpdateBuilder = {
    set(arg: any) {
      lastSetArg = arg;
      return this;
    },
    where() {
      return this;
    },
    execute: async () => ({}),
  };

  const mockDb = {
    selectFrom: mock(() => mockSelectBuilder),
    insertInto: mock(() => mockInsertBuilder),
    updateTable: mock(() => mockUpdateBuilder),
  };

  let settingsService: SettingsService;
  let executeTakeFirstQueue: Array<UserSettings | undefined> = [];

  beforeEach(() => {
    mockLogger.error.mockClear();
    mockLogger.info.mockClear();
    mockLogger.debug.mockClear();
    mockLogger.warn.mockClear();

    mockDb.selectFrom.mockClear();
    mockDb.insertInto.mockClear();
    mockDb.updateTable.mockClear();

    executeTakeFirstQueue = [];
    mockSelectBuilder.executeTakeFirst = async () => executeTakeFirstQueue.shift();
    lastValuesArg = undefined;
    lastSetArg = undefined;

    settingsService = new SettingsService(mockDb as any, mockLogger as any);
  });

  describe("getUserSettings", () => {
    it("should fetch user settings successfully", async () => {
      const mockUserSettings: UserSettings = {
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      };
      mockSelectBuilder.executeTakeFirst = async () => mockUserSettings;

      const result = await settingsService.getUserSettings("user123");

      assert.deepStrictEqual(result, mockUserSettings);
      assert.strictEqual(mockDb.selectFrom.mock.calls.length, 1);
      assert.deepStrictEqual(mockDb.selectFrom.mock.calls[0], ["user_settings"]);
    });

    it("should throw an error when the database query fails", async () => {
      const testError = new Error("Database connection failed");
      mockSelectBuilder.executeTakeFirst = async () => {
        throw testError;
      };

      await assert.rejects(async () => await settingsService.getUserSettings("user123"), {
        message: "Failed to fetch user settings",
      });

      assert.strictEqual(mockLogger.error.mock.calls.length, 1);
    });
  });

  describe("createDefaultSettings", () => {
    it("should create default settings successfully", async () => {
      mockInsertBuilder.execute = async () => ({});
      const beforeDate = new Date().toISOString();

      const result = await settingsService.createDefaultSettings("user123");

      const afterDate = new Date().toISOString();

      assert.strictEqual(result.did, "user123");
      assert.strictEqual(result.inboxEnabled, 1);
      assert.strictEqual(result.customPrompt, null);
      assert.strictEqual(result.profileCardTheme, null);
      assert.strictEqual(result.touchpointLocale, null);
      assert.ok(
        result.createdAt >= beforeDate && result.createdAt <= afterDate,
        `createdAt (${result.createdAt}) should be between ${beforeDate} and ${afterDate}`
      );
      assert.strictEqual(mockDb.insertInto.mock.calls.length, 1);
      assert.deepStrictEqual(mockDb.insertInto.mock.calls[0], ["user_settings"]);
      assert.strictEqual(lastValuesArg.did, "user123");
      assert.strictEqual(lastValuesArg.openProfilesInApp, 1);
      assert.strictEqual(lastValuesArg.inboxEnabled, 1);
      assert.strictEqual(lastValuesArg.customPrompt, null);
    });

    it("should throw an error when the database insert fails", async () => {
      const testError = new Error("Database insert failed");
      mockInsertBuilder.execute = async () => {
        throw testError;
      };

      await assert.rejects(
        async () => await settingsService.createDefaultSettings("user123"),
        (err: any) => {
          assert.strictEqual(err.message, "Failed to create default user settings");
          return true;
        }
      );

      assert.strictEqual(mockLogger.error.mock.calls.length, 1);
    });
  });

  describe("updateSettings", () => {
    it("should create new settings with defaults when they do not exist", async () => {
      executeTakeFirstQueue.push(undefined);
      executeTakeFirstQueue.push({
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      });
      (mockInsertBuilder.execute as any) = async () => ({});

      const result = await settingsService.updateSettings("user123", {
        imageTheme: "default",
      });

      assert.deepStrictEqual(result, {
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      });
      assert.strictEqual(mockDb.selectFrom.mock.calls.length, 2);
      assert.strictEqual(mockDb.insertInto.mock.calls.length, 1);
      assert.strictEqual(mockDb.updateTable.mock.calls.length, 0);
      assert.strictEqual(lastValuesArg.imageTheme, "default");
      assert.strictEqual(lastValuesArg.inboxEnabled, 1);
      assert.strictEqual(lastValuesArg.customPrompt, null);
    });

    it("should fall back to defaults on insert when optional fields are omitted or falsy", async () => {
      executeTakeFirstQueue.push(undefined);
      executeTakeFirstQueue.push({
        did: "user456",
        imageTheme: "default",
        inboxEnabled: 0,
        profanityFilterEnabled: 1,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      });
      (mockInsertBuilder.execute as any) = async () => ({});

      await settingsService.updateSettings("user456", {
        inboxEnabled: false,
        profanityFilterEnabled: true,
      });
      assert.strictEqual(lastValuesArg.imageTheme, "default");
      assert.strictEqual(lastValuesArg.inboxEnabled, 0);
      assert.strictEqual(lastValuesArg.profanityFilterEnabled, 1);
    });

    it("stores the profile-link switch as 0/1, never as a raw boolean", async () => {
      const row = {
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      };
      executeTakeFirstQueue.push({ ...row });
      executeTakeFirstQueue.push({ ...row, openProfilesInApp: 0 });
      (mockUpdateBuilder.execute as any) = async () => ({});

      await settingsService.updateSettings("user123", { openProfilesInApp: false });

      assert.strictEqual(lastSetArg.openProfilesInApp, 0);
    });

    it("writes nothing when no known field is supplied", async () => {
      const row = { did: "user123", inboxEnabled: 1 } as UserSettings;
      executeTakeFirstQueue.push(row, row);

      const result = await settingsService.updateSettings("user123", { inboxEnabled: undefined });

      assert.deepStrictEqual(result, row);
      assert.strictEqual(mockDb.updateTable.mock.calls.length, 0);
    });

    it("should update only the provided fields on an existing row (partial update)", async () => {
      executeTakeFirstQueue.push({
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      });
      executeTakeFirstQueue.push({
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      });
      (mockUpdateBuilder.execute as any) = async () => ({});

      const result = await settingsService.updateSettings("user123", { inboxEnabled: false });

      assert.strictEqual(result!.inboxEnabled, 1);
      assert.strictEqual(mockDb.selectFrom.mock.calls.length, 2);
      assert.strictEqual(mockDb.insertInto.mock.calls.length, 0);
      assert.strictEqual(mockDb.updateTable.mock.calls.length, 1);
      assert.deepStrictEqual(Object.keys(lastSetArg), ["inboxEnabled"]);
      assert.strictEqual(lastSetArg.inboxEnabled, 0);
    });

    it("should persist each individual /customise field when provided", async () => {
      const baseRow = {
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      };
      executeTakeFirstQueue.push({ ...baseRow });
      executeTakeFirstQueue.push({ ...baseRow });
      (mockUpdateBuilder.execute as any) = async () => ({});

      await settingsService.updateSettings("user123", {
        customPrompt: "Ask me anything",
        profileCardTheme: "ember",
        touchpointLocale: "es",
        imageTheme: "twitter",
        profanityFilterEnabled: true,
      });

      assert.deepStrictEqual(lastSetArg, {
        imageTheme: "twitter",
        profanityFilterEnabled: 1,
        customPrompt: "Ask me anything",
        profileCardTheme: "ember",
        touchpointLocale: "es",
      });
    });

    it("should persist uiLocale independently of touchpointLocale", async () => {
      const baseRow = {
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      };
      executeTakeFirstQueue.push({ ...baseRow });
      executeTakeFirstQueue.push({ ...baseRow, uiLocale: "de" });
      (mockUpdateBuilder.execute as any) = async () => ({});

      const result = await settingsService.updateSettings("user123", { uiLocale: "de" });

      assert.deepStrictEqual(Object.keys(lastSetArg), ["uiLocale"]);
      assert.strictEqual(lastSetArg.uiLocale, "de");
      assert.strictEqual(result!.uiLocale, "de");
      assert.strictEqual(result!.touchpointLocale, null);
    });

    it("should coerce truthy inboxEnabled and falsy profanityFilterEnabled on update", async () => {
      const baseRow = {
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: null,
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      };
      executeTakeFirstQueue.push({ ...baseRow });
      executeTakeFirstQueue.push({ ...baseRow });
      (mockUpdateBuilder.execute as any) = async () => ({});

      await settingsService.updateSettings("user123", {
        inboxEnabled: true,
        profanityFilterEnabled: false,
      });

      assert.deepStrictEqual(lastSetArg, {
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
      });
    });

    it("should persist a null customPrompt to unset it", async () => {
      const baseRow = {
        did: "user123",
        imageTheme: "default",
        inboxEnabled: 1,
        profanityFilterEnabled: 0,
        customPrompt: "previously set",
        profileCardTheme: null,
        touchpointLocale: null,
        uiLocale: null,
        defaultClient: null,
        openProfilesInApp: 1,
        atmosphereLinksEnabled: 1,
        createdAt: "2025-06-07T12:00:00.000Z",
      };
      executeTakeFirstQueue.push({ ...baseRow });
      executeTakeFirstQueue.push({ ...baseRow });
      (mockUpdateBuilder.execute as any) = async () => ({});

      await settingsService.updateSettings("user123", { customPrompt: null });

      assert.deepStrictEqual(Object.keys(lastSetArg), ["customPrompt"]);
      assert.strictEqual(lastSetArg.customPrompt, null);
    });

    it("should throw an error when the database operations fail", async () => {
      mockSelectBuilder.executeTakeFirst = async () => {
        throw new Error("Database operation failed");
      };

      await assert.rejects(
        async () => await settingsService.updateSettings("user123", { inboxEnabled: true }),
        { message: "Failed to update user settings" }
      );

      assert.strictEqual(mockDb.selectFrom.mock.calls.length, 1);
      assert.strictEqual(mockLogger.error.mock.calls.length, 2);
    });
  });

  describe("getPdsInfo", () => {
    const resolverReturning = (data: unknown) => ({
      did: { resolveAtprotoData: mock(async () => data) },
    });

    it("returns the PDS URL from the DID document", async () => {
      const result = await settingsService.getPdsInfo(
        "user123",
        resolverReturning({ pds: "https://pds.example.com" }) as any
      );

      assert.deepStrictEqual(result, { pdsUrl: "https://pds.example.com" });
    });

    it("returns a null PDS URL when the DID document has none", async () => {
      assert.deepStrictEqual(
        await settingsService.getPdsInfo("user123", resolverReturning({ pds: null }) as any),
        { pdsUrl: null }
      );
      assert.deepStrictEqual(
        await settingsService.getPdsInfo("user123", resolverReturning(null) as any),
        { pdsUrl: null }
      );
    });

    it("returns a null PDS URL and warns when resolving throws", async () => {
      const idResolver = {
        did: {
          resolveAtprotoData: mock(async () => {
            throw new Error("resolve failed");
          }),
        },
      };

      const result = await settingsService.getPdsInfo("user123", idResolver as any);

      assert.deepStrictEqual(result, { pdsUrl: null });
      assert.strictEqual(mockLogger.warn.mock.calls.length, 1);
    });
  });

  describe("getStats", () => {
    it("should return message count and member since date", async () => {
      executeTakeFirstQueue.push({ count: 42 } as any);
      executeTakeFirstQueue.push({ createdAt: "2025-01-01T00:00:00.000Z" } as any);

      const result = await settingsService.getStats("user123");

      assert.strictEqual(result.messageCount, 42);
      assert.strictEqual(result.memberSince, "2025-01-01T00:00:00.000Z");
      assert.strictEqual(mockDb.selectFrom.mock.calls.length, 2);
    });

    it("should return 0 message count when there are no messages", async () => {
      executeTakeFirstQueue.push(undefined);
      executeTakeFirstQueue.push({ createdAt: "2025-01-01T00:00:00.000Z" } as any);

      const result = await settingsService.getStats("user123");

      assert.strictEqual(result.messageCount, 0);
      assert.strictEqual(result.memberSince, "2025-01-01T00:00:00.000Z");
    });

    it("should return null memberSince when user is not in user_profile", async () => {
      executeTakeFirstQueue.push({ count: 5 } as any);
      executeTakeFirstQueue.push(undefined);

      const result = await settingsService.getStats("user123");

      assert.strictEqual(result.messageCount, 5);
      assert.strictEqual(result.memberSince, null);
    });

    it("should throw when the database query fails", async () => {
      mockSelectBuilder.executeTakeFirst = async () => {
        throw new Error("Database query failed");
      };

      await assert.rejects(async () => await settingsService.getStats("user123"), {
        message: "Failed to fetch user stats",
      });
      assert.strictEqual(mockLogger.error.mock.calls.length, 1);
    });
  });
});
