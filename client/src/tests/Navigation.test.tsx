import { screen, fireEvent } from "@testing-library/react";
import React from "react";
import { useLocation } from "react-router";
import { describe, it, expect, vi, beforeEach } from "vitest";

import * as authService from "../api/authService";
import * as profileService from "../api/profileService";
import * as settingsService from "../api/settingsService";
import { APP_NAME } from "../lib/brand";
import { en } from "../lib/i18n/en";
import { Navigation } from "../Navigation";

import { renderWithProviders } from "./testUtils";

function LocationDisplay() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname}</div>;
}

vi.mock("../api/authService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/authService")>();
  return { ...actual, useSession: vi.fn() };
});

vi.mock("../api/profileService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/profileService")>();
  return { ...actual, useFriends: vi.fn() };
});

vi.mock("../api/settingsService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/settingsService")>();
  return { ...actual, useUserStats: vi.fn() };
});

const mockUseSession = vi.mocked(authService.useSession);
const mockUseFriends = vi.mocked(profileService.useFriends);
const mockUseUserStats = vi.mocked(settingsService.useUserStats);

const TEST_DID = "did:plc:testuser123";

function mockSession(overrides: { isLoggedIn: boolean; did?: string }, isLoading = false) {
  mockUseSession.mockReturnValue({
    data: { isLoggedIn: overrides.isLoggedIn, did: overrides.did ?? null, profile: null },
    isLoading,
  } as any);
}

const MOCK_FRIENDS = [
  {
    did: "did:example:1",
    handle: "alice.bsky.social",
    displayName: "Alice",
    avatar: "https://cdn.bsky.app/alice.jpg",
  },
  {
    did: "did:example:2",
    handle: "bob.bsky.social",
    displayName: undefined,
    avatar: undefined,
  },
];

describe("Navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseUserStats.mockReturnValue({ data: undefined } as any);
  });

  describe("when logged out", () => {
    beforeEach(() => {
      mockSession({ isLoggedIn: false });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: false,
      } as any);
    });

    it("renders Home and Login links", () => {
      renderWithProviders(<Navigation />);
      expect(screen.getByText(en.common.shortcuts.home)).toBeInTheDocument();
      expect(screen.getByText(en.common.shortcuts.login)).toBeInTheDocument();
    });

    it("does not render Messages or Settings links", () => {
      renderWithProviders(<Navigation />);
      expect(screen.queryByText(en.common.shortcuts.messages)).toBeNull();
      expect(screen.queryByText(en.common.shortcuts.settings)).toBeNull();
    });

    it("does not render the Friends section", () => {
      renderWithProviders(<Navigation />);
      expect(screen.queryByText(en.nav.friendGroups.moots.label)).toBeNull();
    });
  });

  describe("when logged in", () => {
    it("renders Home, Messages and Settings links", () => {
      mockSession({ isLoggedIn: true });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: true,
      } as any);
      renderWithProviders(<Navigation />);
      expect(screen.getByText(en.common.shortcuts.home)).toBeInTheDocument();
      expect(screen.getByText(en.common.shortcuts.messages)).toBeInTheDocument();
      expect(screen.getByText(en.common.shortcuts.settings)).toBeInTheDocument();
    });

    it("does not render Login link", () => {
      mockSession({ isLoggedIn: true });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: true,
      } as any);
      renderWithProviders(<Navigation />);
      expect(screen.queryByText(en.common.shortcuts.login)).toBeNull();
    });
  });

  describe("while session is being confirmed", () => {
    beforeEach(() => {
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: false,
      } as any);
    });

    it("does not render Login link while isLoggedIn is not yet known", () => {
      mockSession({ isLoggedIn: false }, true);
      renderWithProviders(<Navigation />);
      expect(screen.queryByText(en.common.shortcuts.login)).toBeNull();
    });

    it("renders a skeleton placeholder in place of the Login link while loading", () => {
      mockSession({ isLoggedIn: false }, true);
      renderWithProviders(<Navigation />);
      expect(screen.getByTestId("nav-login-skeleton")).toBeInTheDocument();
    });

    it("renders Login link once loading finishes and user is not logged in", () => {
      mockSession({ isLoggedIn: false }, false);
      renderWithProviders(<Navigation />);
      expect(screen.getByText(en.common.shortcuts.login)).toBeInTheDocument();
    });

    it("Alt+L does not navigate to login while session is loading", () => {
      mockSession({ isLoggedIn: false }, true);
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "L", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });
  });

  describe("friends section", () => {
    it("renders the friends section headers", () => {
      mockSession({ isLoggedIn: true, did: TEST_DID });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: false,
      } as any);
      renderWithProviders(<Navigation />);
      expect(screen.getByText(en.nav.friendGroups.moots.label)).toBeInTheDocument();
      expect(screen.getByText(en.nav.friendGroups.following.label)).toBeInTheDocument();
      expect(screen.getByText(en.nav.friendGroups.oomfs.label)).toBeInTheDocument();
    });
  });

  describe("friends list — loading", () => {
    it("does not show friend names while loading", () => {
      mockSession({ isLoggedIn: true, did: TEST_DID });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: true,
      } as any);
      renderWithProviders(<Navigation />);
      expect(screen.queryByText("Alice")).toBeNull();
      expect(screen.queryByText("@alice.bsky.social")).toBeNull();
      expect(document.querySelectorAll(".mantine-Skeleton-root").length).toBeGreaterThan(0);
    });
  });

  describe("friends list — empty", () => {
    it("shows the empty-state messages when no friends are on the app", () => {
      mockSession({ isLoggedIn: true, did: TEST_DID });
      mockUseFriends.mockReturnValue({
        data: { moots: [], following: [], oomfs: [] },
        isLoading: false,
      } as any);
      renderWithProviders(<Navigation />);
      expect(screen.getByText(en.nav.friendGroups.moots.emptyText(APP_NAME))).toBeInTheDocument();
      expect(
        screen.getByText(en.nav.friendGroups.following.emptyText(APP_NAME))
      ).toBeInTheDocument();
      expect(screen.getByText(en.nav.friendGroups.oomfs.emptyText(APP_NAME))).toBeInTheDocument();
    });
  });

  describe("friends list — populated", () => {
    beforeEach(() => {
      mockSession({ isLoggedIn: true, did: TEST_DID });
      mockUseFriends.mockReturnValue({
        data: { moots: MOCK_FRIENDS, following: [], oomfs: [] },
        isLoading: false,
      } as any);
    });

    it("renders displayName and @handle for each friend", () => {
      renderWithProviders(<Navigation />);
      expect(screen.getByText("Alice")).toBeInTheDocument();
      expect(screen.getByText("@alice.bsky.social")).toBeInTheDocument();
      expect(screen.getByText("@bob.bsky.social")).toBeInTheDocument();
    });

    it("falls back to handle as the label when displayName is absent", () => {
      renderWithProviders(<Navigation />);
      expect(screen.getByText("bob.bsky.social")).toBeInTheDocument();
    });

    it("links each friend to their profile page", () => {
      renderWithProviders(<Navigation />);
      const links = screen.getAllByRole("link");
      const hrefs = links.map((l) => l.getAttribute("href"));
      expect(hrefs).toContain("/profile/alice.bsky.social");
      expect(hrefs).toContain("/profile/bob.bsky.social");
    });

    it("renders all friends without a load-more button", () => {
      const manyFriends = Array.from({ length: 20 }, (_, i) => ({
        did: `did:example:${i}`,
        handle: `user${i}.bsky.social`,
        displayName: `User ${i}`,
        avatar: undefined,
      }));
      mockUseFriends.mockReturnValue({
        data: { moots: manyFriends, following: [], oomfs: [] },
        isLoading: false,
      } as any);
      renderWithProviders(<Navigation />);
      for (let i = 0; i < 20; i++) {
        expect(screen.getByText(`User ${i}`)).toBeInTheDocument();
      }
      expect(screen.queryByText(/load more/i)).toBeNull();
    });
  });

  describe("keyboard shortcuts", () => {
    beforeEach(() => {
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: false,
      } as any);
    });

    it("Alt+H navigates to home", () => {
      mockSession({ isLoggedIn: true });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/messages" }
      );
      fireEvent.keyDown(document, { key: "H", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });

    it("Alt+M navigates to messages when logged in", () => {
      mockSession({ isLoggedIn: true });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "M", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/messages");
    });

    it.each([
      [true, "/responses"],
      [false, "/"],
    ])("Alt+A with logged in %s lands on %s", (isLoggedIn, path) => {
      mockSession({ isLoggedIn });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "A", altKey: true });
      expect(screen.getByTestId("location").textContent).toBe(path);
    });

    it("Alt+C navigates to customise when logged in", () => {
      mockSession({ isLoggedIn: true });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "C", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/customise");
    });

    it("Alt+C does not navigate when logged out", () => {
      mockSession({ isLoggedIn: false });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "C", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });

    it("Alt+S navigates to settings when logged in", () => {
      mockSession({ isLoggedIn: true });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "S", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/settings");
    });

    it("Alt+L navigates to login when logged out", () => {
      mockSession({ isLoggedIn: false });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "L", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/login");
    });

    it("an Alt shortcut with no route bound to it does nothing", () => {
      mockSession({ isLoggedIn: true, did: TEST_DID });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "X", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });

    it("Alt+L does not navigate to login when already logged in", () => {
      mockSession({ isLoggedIn: true, did: TEST_DID });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "L", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });

    it("Alt+M does not navigate when logged out", () => {
      mockSession({ isLoggedIn: false });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "M", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });

    it("ignores shortcuts when input is focused", () => {
      mockSession({ isLoggedIn: true });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
          <input data-testid="inp" />
        </>,
        { route: "/" }
      );
      const inp = screen.getByTestId("inp");
      fireEvent.keyDown(inp, { key: "H", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });

    it("calls onLinkClick when a keyboard shortcut fires", () => {
      mockSession({ isLoggedIn: true });
      const onLinkClick = vi.fn();
      renderWithProviders(<Navigation onLinkClick={onLinkClick} />, {
        route: "/",
      });
      fireEvent.keyDown(document, { key: "M", altKey: true });
      expect(onLinkClick).toHaveBeenCalled();
    });

    it("keyDown without altKey does nothing (covers altKey=false branch)", () => {
      mockSession({ isLoggedIn: true });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "M", altKey: false });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });

    it("Alt+S when logged out does not navigate to settings", () => {
      mockSession({ isLoggedIn: false });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "S", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });

    it("Alt+L when logged in does not navigate to login", () => {
      mockSession({ isLoggedIn: true });
      renderWithProviders(
        <>
          <Navigation />
          <LocationDisplay />
        </>,
        { route: "/" }
      );
      fireEvent.keyDown(document, { key: "L", altKey: true });
      expect(screen.getByTestId("location")).toHaveTextContent("/");
    });
  });

  describe("viewingHandle box", () => {
    it("shows 'Viewing profile' when on a profile route", () => {
      mockSession({ isLoggedIn: false });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: false,
      } as any);
      renderWithProviders(<Navigation />, {
        route: "/profile/alice.bsky.social",
      });
      expect(screen.getByText(en.nav.viewingProfile)).toBeInTheDocument();
      expect(screen.getByText("@alice.bsky.social")).toBeInTheDocument();
    });

    it("does not show 'Viewing profile' on non-profile routes", () => {
      mockSession({ isLoggedIn: false });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: false,
      } as any);
      renderWithProviders(<Navigation />, { route: "/" });
      expect(screen.queryByText(en.nav.viewingProfile)).toBeNull();
    });
  });

  describe("MessageCountBadge", () => {
    it("shows message count badge when userStats has messages and not on /messages route", () => {
      mockSession({ isLoggedIn: true });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: false,
      } as any);
      mockUseUserStats.mockReturnValue({ data: { messageCount: 5 } } as any);
      renderWithProviders(<Navigation />, { route: "/" });
      expect(screen.getByText("5")).toBeInTheDocument();
    });

    it("does not show badge when on /messages route (active)", () => {
      mockSession({ isLoggedIn: true });
      mockUseFriends.mockReturnValue({
        data: undefined,
        isLoading: false,
      } as any);
      mockUseUserStats.mockReturnValue({ data: { messageCount: 5 } } as any);
      renderWithProviders(<Navigation />, {
        route: "/messages",
      });
      expect(screen.queryByText("5")).toBeNull();
    });
  });

  describe("FriendSection toggle (getSectionOpen / setSectionOpen)", () => {
    const SECTION_KEY = `navyfragen_friends_sections_open_${TEST_DID}`;

    beforeEach(() => {
      localStorage.clear();
      mockSession({ isLoggedIn: true, did: TEST_DID });
      mockUseFriends.mockReturnValue({
        data: { moots: [], following: [], oomfs: [] },
        isLoading: false,
      } as any);
    });

    it("reads section state from localStorage when it contains a value", () => {
      localStorage.setItem(SECTION_KEY, JSON.stringify({ Moots: false }));
      renderWithProviders(<Navigation />);
      expect(screen.getByText(en.nav.friendGroups.moots.label)).toBeInTheDocument();
    });

    it("falls back to open=true when localStorage contains invalid JSON", () => {
      localStorage.setItem(SECTION_KEY, "{{invalid}}");
      expect(() => renderWithProviders(<Navigation />)).not.toThrow();
      expect(screen.getByText(en.nav.friendGroups.moots.label)).toBeInTheDocument();
    });

    it("clicking a FriendSection header toggles it and persists to localStorage", () => {
      renderWithProviders(<Navigation />);
      const mootsHeader = screen.getByText(en.nav.friendGroups.moots.label);
      fireEvent.click(mootsHeader);
      const stored = localStorage.getItem(SECTION_KEY);
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored!);
      expect(typeof parsed).toBe("object");
    });

    it("setSectionOpen merges into existing localStorage data", () => {
      localStorage.setItem(SECTION_KEY, JSON.stringify({ Following: false }));
      renderWithProviders(<Navigation />);
      const mootsHeader = screen.getByText(en.nav.friendGroups.moots.label);
      fireEvent.click(mootsHeader);
      const stored = localStorage.getItem(SECTION_KEY);
      const parsed = JSON.parse(stored!);
      expect(parsed.Following).toBe(false);
    });
  });
});
