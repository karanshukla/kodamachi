/* v8 ignore start */
import { Logger } from "pino";

import type { Database } from "../database/db";
import type { IdResolver } from "@atproto/identity";
import { toDbBoolean } from "../lib/db-boolean";

export interface UserSettings {
  did: string;
  imageTheme: string;
  inboxEnabled: number;
  profanityFilterEnabled: number;
  customPrompt: string | null;
  profileCardTheme: string | null;
  touchpointLocale: string | null;
  uiLocale: string | null;
  defaultClient: string | null;
  openProfilesInApp: number;
  atmosphereLinksEnabled: number;
  createdAt: string;
}

const USE_APP_DEFAULT = null;

const SETTINGS_DEFAULTS = {
  imageTheme: "default",
  inboxEnabled: toDbBoolean(true),
  profanityFilterEnabled: toDbBoolean(false),
  customPrompt: USE_APP_DEFAULT,
  profileCardTheme: USE_APP_DEFAULT,
  touchpointLocale: USE_APP_DEFAULT,
  uiLocale: USE_APP_DEFAULT,
  defaultClient: USE_APP_DEFAULT,
  openProfilesInApp: toDbBoolean(true),
  atmosphereLinksEnabled: toDbBoolean(true),
} satisfies Omit<UserSettings, "did" | "createdAt">;

export interface UpdatableSettings {
  imageTheme?: string;
  inboxEnabled?: boolean;
  profanityFilterEnabled?: boolean;
  customPrompt?: string | null;
  profileCardTheme?: string | null;
  touchpointLocale?: string | null;
  uiLocale?: string | null;
  defaultClient?: string | null;
  openProfilesInApp?: boolean;
  atmosphereLinksEnabled?: boolean;
}

const BOOLEAN_SETTINGS = [
  "inboxEnabled",
  "profanityFilterEnabled",
  "openProfilesInApp",
  "atmosphereLinksEnabled",
] as const satisfies readonly (keyof UpdatableSettings)[];

/** Only supplied keys, so changing one setting never resets the rest. */
function toSettingsColumns(updates: UpdatableSettings): Record<string, unknown> {
  const columns: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    const isBooleanColumn = (BOOLEAN_SETTINGS as readonly string[]).includes(key);
    columns[key] = isBooleanColumn ? toDbBoolean(Boolean(value)) : value;
  }

  return columns;
}

export class SettingsService {
  constructor(
    private db: Database,
    private logger: Logger
  ) {}
  /* v8 ignore stop */

  async getUserSettings(userDid: string): Promise<UserSettings | undefined> {
    try {
      return await this.db
        .selectFrom("user_settings")
        .selectAll()
        .where("did", "=", userDid)
        .executeTakeFirst();
    } catch (err) {
      this.logger.error({ err, did: userDid }, "Failed to fetch user settings");
      throw new Error("Failed to fetch user settings", { cause: err });
    }
  }

  async createDefaultSettings(userDid: string): Promise<UserSettings> {
    const defaultSettings: UserSettings = {
      did: userDid,
      ...SETTINGS_DEFAULTS,
      createdAt: new Date().toISOString(),
    };

    try {
      await this.db.insertInto("user_settings").values(defaultSettings).execute();

      return defaultSettings;
    } catch (err) {
      this.logger.error({ err, did: userDid }, "Failed to create default user settings");
      throw new Error("Failed to create default user settings", { cause: err });
    }
  }

  async getStats(userDid: string): Promise<{
    messageCount: number;
    memberSince: string | null;
  }> {
    try {
      const countResult = await this.db
        .selectFrom("message")
        .select((eb) => eb.fn.countAll<number>().as("count"))
        .where("recipient", "=", userDid)
        .executeTakeFirst();

      const profile = await this.db
        .selectFrom("user_profile")
        .select("createdAt")
        .where("did", "=", userDid)
        .executeTakeFirst();

      return {
        messageCount: Number(countResult?.count ?? 0),
        memberSince: profile?.createdAt ?? null,
      };
    } catch (err) {
      this.logger.error({ err, did: userDid }, "Failed to fetch user stats");
      throw new Error("Failed to fetch user stats", { cause: err });
    }
  }

  async getPdsInfo(userDid: string, idResolver: IdResolver): Promise<{ pdsUrl: string | null }> {
    try {
      const atprotoData = await idResolver.did.resolveAtprotoData(userDid);
      return { pdsUrl: atprotoData?.pds ?? null };
    } catch (err) {
      this.logger.warn({ err, did: userDid }, "Failed to resolve PDS URL from DID document");
      return { pdsUrl: null };
    }
  }

  async updateSettings(
    userDid: string,
    updates: UpdatableSettings
  ): Promise<UserSettings | undefined> {
    try {
      const existingSettings = await this.getUserSettings(userDid);
      const columns = toSettingsColumns(updates);

      if (!existingSettings) {
        await this.db
          .insertInto("user_settings")
          .values({
            did: userDid,
            ...SETTINGS_DEFAULTS,
            ...columns,
            createdAt: new Date().toISOString(),
          })
          .execute();
      } else if (Object.keys(columns).length > 0) {
        await this.db
          .updateTable("user_settings")
          .set(columns)
          .where("did", "=", userDid)
          .execute();
      }

      return await this.getUserSettings(userDid);
    } catch (err) {
      this.logger.error({ err, did: userDid }, "Failed to update user settings");
      throw new Error("Failed to update user settings", { cause: err });
    }
  }
  /* v8 ignore next 1 */
}
