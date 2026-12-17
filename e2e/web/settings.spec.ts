import { test, expect } from "@playwright/test";

import { en } from "../../client/src/lib/i18n/en";

test.use({ storageState: "e2e/.auth/user.json" });

test.beforeEach(async ({ page }) => {
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/settings/);
  await expect(
    page.getByRole("heading", { name: en.settingsPage.heading, exact: true })
  ).toBeVisible({
    timeout: 10_000,
  });
});

test("settings page renders key cards", async ({ page }) => {
  await expect(
    page.getByRole("heading", { name: en.settingsPage.defaultClient, exact: true })
  ).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    page.getByRole("heading", { name: en.pushNotificationsCard.title, exact: true })
  ).toBeVisible();
});

test("feed card links to the kodamachi feed on Bluesky", async ({ page }) => {
  const link = page.getByRole("link", { name: en.settingsPage.openFeedOnBluesky, exact: true });
  await expect(link).toHaveAttribute(
    "href",
    "https://bsky.app/profile/kodamachi.app/feed/kodamachi"
  );
  await expect(link).toHaveAttribute("target", "_blank");
});

test("PDS sync shows as removed: switched off and disabled", async ({ page }) => {
  const sync = page.getByRole("switch", { name: en.settingsPage.pdsSync });
  await expect(sync).toBeVisible({ timeout: 10_000 });
  await expect(sync).not.toBeChecked();
  await expect(sync).toBeDisabled();
});
