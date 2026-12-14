import { test, expect, type Page } from "@playwright/test";

import { en } from "../../client/src/lib/i18n/en";
import {
  getTouchpointTranslations,
  touchpointLocales,
} from "../../client/src/lib/touchpointTranslations";
import { regexFromTemplate } from "../helpers/i18n";
import { flipSettingsSwitch, settingsSwitch } from "../helpers/settings-switch";

const spanish = touchpointLocales.find((l) => l.value === "es")!;
const t = getTouchpointTranslations("en");

test.use({ storageState: "e2e/.auth/user.json" });

const handle = () => {
  const h = process.env.E2E_HANDLE;
  if (!h) throw new Error("E2E_HANDLE must be set");
  return h;
};

async function getSettings(page: Page) {
  const res = await page.request.get("/api/settings");
  expect(res.ok(), "GET /api/settings succeeded").toBeTruthy();
  return (await res.json()) as Record<string, unknown>;
}

async function patchSettings(page: Page, patch: Record<string, unknown>) {
  const res = await page.request.post("/api/settings", { data: patch });
  expect(res.ok(), `POST /api/settings with ${JSON.stringify(patch)} succeeded`).toBeTruthy();
  return (await res.json()) as Record<string, unknown>;
}

/**
 * The page saves a control's change in the background, so a GET straight after
 * the click can still see the old value. Start this before the click and await
 * it before reading settings back.
 */
function settingsSaved(page: Page) {
  return page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/api/settings"
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto("/customise");
  await expect(page).toHaveURL(/\/customise/);
  await expect(
    page.getByRole("heading", { name: en.customisePage.heading, exact: true })
  ).toBeVisible({
    timeout: 10_000,
  });
});

test("customise page renders the wired cards", async ({ page }) => {
  await expect(page.getByText(en.customisePage.yourPublicProfile, { exact: true })).toBeVisible();
  await expect(page.getByText(en.customisePage.languages, { exact: true })).toBeVisible();
  await expect(page.getByText(en.customisePage.messageIntake, { exact: true })).toBeVisible();
  await expect(page.getByText(en.customisePage.profilePrompt, { exact: true })).toBeVisible();
  await expect(page.getByText(en.customisePage.appLanguage, { exact: true })).toBeVisible();
  await expect(page.getByText(en.customisePage.messageLanguage, { exact: true })).toBeVisible();
  await expect(page.getByText(en.customisePage.profileCardColour, { exact: true })).toBeVisible();
  await expect(page.getByText(en.customisePage.inbox, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(en.customisePage.profanityFilter, { exact: true })).toBeVisible();
  // "What sends a push" is not catalog copy, so there is no `en.*` key for it.
  await expect(page.getByText("What sends a push", { exact: true })).toHaveCount(0);
});

test("inbox toggle flips and is restored afterwards", async ({ page }) => {
  const toggle = settingsSwitch(page, en.customisePage.inbox);
  await expect(toggle).toBeVisible({ timeout: 10_000 });
  const initiallyChecked = await toggle.isChecked();

  await flipSettingsSwitch(toggle);
  // The switch follows the settings query, so wait for the server value first.
  await expect
    .poll(async () => Boolean((await getSettings(page)).inboxEnabled), {
      timeout: 10_000,
    })
    .toBe(!initiallyChecked);
  await expect(toggle).toBeChecked({ checked: !initiallyChecked });

  await flipSettingsSwitch(toggle);
  await expect
    .poll(async () => Boolean((await getSettings(page)).inboxEnabled), {
      timeout: 10_000,
    })
    .toBe(initiallyChecked);
  await expect(toggle).toBeChecked({ checked: initiallyChecked });
});

test("profanity filter toggle flips and is restored afterwards", async ({ page }) => {
  const toggle = settingsSwitch(page, en.customisePage.profanityFilter);
  await expect(toggle).toBeVisible({ timeout: 10_000 });
  const initiallyChecked = await toggle.isChecked();

  await flipSettingsSwitch(toggle);
  await expect
    .poll(async () => Boolean((await getSettings(page)).profanityFilterEnabled), {
      timeout: 10_000,
    })
    .toBe(!initiallyChecked);
  await expect(toggle).toBeChecked({ checked: !initiallyChecked });

  await flipSettingsSwitch(toggle);
  await expect
    .poll(async () => Boolean((await getSettings(page)).profanityFilterEnabled), {
      timeout: 10_000,
    })
    .toBe(initiallyChecked);
  await expect(toggle).toBeChecked({ checked: initiallyChecked });
});

test("two switches flipped back to back both land", async ({ page }) => {
  const inbox = settingsSwitch(page, en.customisePage.inbox);
  const filter = settingsSwitch(page, en.customisePage.profanityFilter);
  await expect(inbox).toBeVisible({ timeout: 10_000 });
  await expect(filter).toBeVisible({ timeout: 10_000 });

  const inboxWas = await inbox.isChecked();
  const filterWas = await filter.isChecked();

  try {
    // No wait between flips: the second save starts while the first is in flight.
    await flipSettingsSwitch(inbox);
    await flipSettingsSwitch(filter);

    await expect
      .poll(
        async () => {
          const settings = await getSettings(page);
          return [Boolean(settings.inboxEnabled), Boolean(settings.profanityFilterEnabled)];
        },
        { timeout: 10_000 }
      )
      .toEqual([!inboxWas, !filterWas]);
  } finally {
    await patchSettings(page, {
      inboxEnabled: inboxWas,
      profanityFilterEnabled: filterWas,
    });
  }
});

test("custom prompt persists on blur and is cleared afterwards", async ({ page }) => {
  const input = page.getByLabel(en.customisePage.profilePrompt);
  await expect(input).toBeVisible({ timeout: 10_000 });
  await expect(input).toBeEnabled({ timeout: 10_000 });

  const prompt = `[e2e prompt ${Date.now()}] Ask me anything`;
  await input.fill(prompt);
  await input.blur();

  let settings = await getSettings(page);
  expect(settings.customPrompt).toBe(prompt);

  await input.fill("");
  await input.blur();
  settings = await getSettings(page);
  expect(settings.customPrompt).toBeNull();
});

test("message language selector changes locale and is restored afterwards", async ({ page }) => {
  const select = page.getByRole("combobox", { name: en.customisePage.messageLanguage });
  await expect(select).toBeVisible({ timeout: 10_000 });
  await expect(select).toBeEnabled({ timeout: 10_000 });

  const initial = (await getSettings(page)).touchpointLocale ?? null;

  try {
    await select.click();
    const saved = settingsSaved(page);
    await page.getByRole("option", { name: spanish.label, exact: true }).click();
    expect((await saved).ok(), "the language change saved").toBeTruthy();

    expect((await getSettings(page)).touchpointLocale).toBe("es");
  } finally {
    await patchSettings(page, { touchpointLocale: initial });
  }
  expect((await getSettings(page)).touchpointLocale ?? null).toBe(initial);
});

test("profile card colour swatch changes theme and is restored afterwards", async ({ page }) => {
  const ember = page.getByRole("button", { name: en.themes.profileCard.ember, exact: true });
  await expect(ember).toBeVisible({ timeout: 10_000 });
  await expect(ember).toBeEnabled({ timeout: 10_000 });

  const initial = (await getSettings(page)).profileCardTheme ?? null;

  try {
    const saved = settingsSaved(page);
    await ember.click();
    expect((await saved).ok(), "the colour change saved").toBeTruthy();

    expect((await getSettings(page)).profileCardTheme).toBe("ember");
  } finally {
    await patchSettings(page, { profileCardTheme: initial });
  }
  expect((await getSettings(page)).profileCardTheme ?? null).toBe(initial);
});

test("closed inbox shows a not-accepting-messages state on the public profile", async ({
  page,
}) => {
  await patchSettings(page, { inboxEnabled: false });

  try {
    await page.goto(`/profile/${handle()}`);
    // The card stays themed; only the send form is replaced.
    await expect(page.getByText(t.inboxClosed)).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByLabel(regexFromTemplate(t.headline))).toHaveCount(0);
    await expect(page.getByRole("button", { name: t.sendLabel, exact: true })).toHaveCount(0);
  } finally {
    await patchSettings(page, { inboxEnabled: true });
  }
});

test("profanity filter silently drops a flagged message", async ({ page }) => {
  await patchSettings(page, { profanityFilterEnabled: true });
  const session = await page.request.get("/api/session");
  const { did } = await session.json();

  try {
    const statsBefore = await (await page.request.get("/api/stats")).json();

    const profane = await page.request.post("/api/messages/send", {
      data: { recipient: did, message: `you are such a fuck [e2e ${Date.now()}]` },
    });
    expect(profane.ok(), "profane send returned success to sender").toBeTruthy();

    const clean = await page.request.post("/api/messages/send", {
      data: {
        recipient: did,
        message: `[e2e profanity ${Date.now()}] what's your favorite color?`,
      },
    });
    expect(clean.ok(), "clean send returned success").toBeTruthy();

    const statsAfter = await (await page.request.get("/api/stats")).json();
    expect(statsAfter.messageCount).toBe(statsBefore.messageCount + 1);

    const msgs = await (await page.request.get(`/api/messages/${did}`)).json();
    const bodies: string[] = msgs.messages.map((m: { message: string }) => m.message);
    expect(bodies.some((b) => b.includes("fuck"))).toBeFalsy();
    expect(bodies.some((b) => b.includes("favorite color"))).toBeTruthy();

    const cleanMsg = msgs.messages.find((m: { message: string }) =>
      m.message.includes("favorite color")
    );
    if (cleanMsg) await page.request.delete(`/api/messages/${cleanMsg.tid}`);
  } finally {
    await patchSettings(page, { profanityFilterEnabled: false });
  }
});
