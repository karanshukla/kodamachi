import { screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";

import { APP_DOMAIN, APP_NAME } from "../../lib/brand";
import { en } from "../../lib/i18n/en";
import Privacy from "../../pages/Privacy";
import { renderWithProviders } from "../testUtils";

const t = en.privacyPage;

describe("Privacy page", () => {
  it("shows the title, the date it was updated, and every section", () => {
    renderWithProviders(<Privacy />);
    expect(screen.getByRole("heading", { level: 1, name: t.title })).toBeInTheDocument();
    expect(screen.getByText(t.updated)).toBeInTheDocument();
    expect(screen.getByText(t.intro(APP_NAME))).toBeInTheDocument();
    for (const section of [t.signingIn, t.asking, t.inbox, t.notifications, t.deleting]) {
      expect(screen.getByRole("heading", { level: 2, name: section.heading })).toBeInTheDocument();
      expect(screen.getByText(section.body(APP_NAME))).toBeInTheDocument();
    }
    expect(screen.getByRole("heading", { level: 2, name: t.bluesky.heading })).toBeInTheDocument();
    expect(screen.getByText(t.questions.changes)).toBeInTheDocument();
  });

  it("links to Bluesky's privacy policy and both contact channels", () => {
    renderWithProviders(<Privacy />);
    expect(screen.getByRole("link", { name: t.bluesky.policyLink })).toHaveAttribute(
      "href",
      "https://bsky.social/about/support/privacy-policy"
    );
    expect(screen.getByRole("link", { name: `@${APP_DOMAIN}` })).toHaveAttribute(
      "href",
      `https://bsky.app/profile/${APP_DOMAIN}`
    );
    expect(screen.getByRole("link", { name: t.questions.githubLink })).toBeInTheDocument();
  });
});
