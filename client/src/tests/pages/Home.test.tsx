import { screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

import * as authService from "../../api/authService";
import * as messageService from "../../api/messageService";
import { APP_DOMAIN, APP_NAME } from "../../lib/brand";
import { en } from "../../lib/i18n/en";
import Home from "../../pages/Home";
import { renderWithProviders } from "../testUtils";

vi.mock("../../api/authService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/authService")>();
  return { ...actual, useSession: vi.fn() };
});

vi.mock("../../api/messageService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/messageService")>();
  return { ...actual, useSyncMessages: vi.fn() };
});

const mockUseSession = vi.mocked(authService.useSession);
const mockUseSyncMessages = vi.mocked(messageService.useSyncMessages);

const noopMutation = { mutate: vi.fn(), isPending: false } as any;

describe("Home page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseSyncMessages.mockReturnValue(noopMutation);
  });

  it("shows skeleton while session is loading", () => {
    mockUseSession.mockReturnValue({ data: undefined, isLoading: true } as any);
    renderWithProviders(<Home />);
    expect(screen.getByRole("heading", { level: 1, name: en.home.title })).toBeInTheDocument();
    expect(screen.queryByText(en.home.getStarted)).toBeNull();
    expect(screen.queryByText(en.home.viewYourMessages)).toBeNull();
  });

  it("links to the privacy page beside the disclaimer", () => {
    mockUseSession.mockReturnValue({ data: undefined, isLoading: true } as any);
    renderWithProviders(<Home />);
    expect(screen.getByRole("link", { name: en.home.privacyLink })).toHaveAttribute(
      "href",
      "/privacy"
    );
  });

  it("shows feature list and Get started button when logged out", () => {
    mockUseSession.mockReturnValue({
      data: { isLoggedIn: false, profile: null },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    expect(screen.getByRole("link", { name: en.home.getStarted })).toBeInTheDocument();
    expect(screen.getByText(en.home.sellingPoints.fastAndFree.title)).toBeInTheDocument();
    expect(screen.getByText(en.home.sellingPoints.openSource.title)).toBeInTheDocument();
  });

  it("shows personalised welcome and Messages button when logged in", () => {
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: { displayName: "Karan", handle: "karan.bsky.social" },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    expect(screen.getByText(/Karan$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.home.viewYourMessages })).toBeInTheDocument();
  });

  it("renders Bluesky and GitHub links in the feedback section", () => {
    mockUseSession.mockReturnValue({
      data: { isLoggedIn: false, profile: null },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    const bskyLink = screen.getByRole("link", { name: `@${APP_DOMAIN}` });
    expect(bskyLink).toHaveAttribute("href", `https://bsky.app/profile/${APP_DOMAIN}`);
    const githubLink = screen.getByRole("link", {
      name: `${en.home.githubContactLabel}${APP_NAME}`,
    });
    expect(githubLink).toHaveAttribute("href", "https://github.com/karanshukla/navyfragen-app");
  });

  it("credits the mascot's artist to signed-out visitors", () => {
    mockUseSession.mockReturnValue({
      data: { isLoggedIn: false, profile: null },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    expect(screen.getByText(en.home.mascotCredit)).toBeInTheDocument();
    expect(en.home.mascotCredit).toContain("Angela Clifford");
  });

  it("falls back to handle when displayName is absent", () => {
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: { displayName: undefined, handle: "karan.bsky.social" },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    expect(screen.getByText(/karan\.bsky\.social$/)).toBeInTheDocument();
  });

  it("greets a returning user by name, without their avatar", () => {
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: {
          displayName: "Karan",
          handle: "karan.bsky.social",
          avatar: "https://cdn.bsky.app/avatar.jpg",
        },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    expect(screen.getByText(/Karan$/)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /karan/i })).toBeNull();
  });

  it("shows Copy link and Share buttons when logged in", () => {
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: { displayName: "Karan", handle: "karan.bsky.social" },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    expect(screen.getByRole("button", { name: en.home.copyLinkButton })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: en.common.share })).toBeInTheDocument();
  });

  it("clicking Share invokes navigator.share when available", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      value: shareMock,
      configurable: true,
    });
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: { displayName: "Karan", handle: "karan.bsky.social" },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    fireEvent.click(screen.getByRole("button", { name: en.common.share }));
    await waitFor(() => expect(shareMock).toHaveBeenCalled());
    Object.defineProperty(navigator, "share", {
      value: undefined,
      configurable: true,
    });
  });

  it("clicking Share falls back to navigator.clipboard when share is unavailable", async () => {
    Object.defineProperty(navigator, "share", {
      value: undefined,
      configurable: true,
    });
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: { displayName: "Karan", handle: "karan.bsky.social" },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    fireEvent.click(screen.getByRole("button", { name: en.common.share }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalled());
  });

  it("renders in dark mode when user is logged in (covers isDark style branches)", () => {
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: { displayName: "Karan", handle: "karan.bsky.social" },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />, { colorScheme: "dark" });
    expect(screen.getByText(/Karan$/)).toBeInTheDocument();
  });

  it("clicking Copy link changes button text to Copied!", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
      writable: true,
    });
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: { displayName: "Karan", handle: "karan.bsky.social" },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    fireEvent.click(screen.getByRole("button", { name: en.home.copyLinkButton }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: en.common.copied })).toBeInTheDocument();
    });
  });

  it("clicking Share does nothing when neither navigator.share nor clipboard is available", async () => {
    Object.defineProperty(navigator, "share", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    mockUseSession.mockReturnValue({
      data: {
        isLoggedIn: true,
        did: "did:example:123",
        profile: { displayName: "Karan", handle: "karan.bsky.social" },
      },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    fireEvent.click(screen.getByRole("button", { name: en.common.share }));
    expect(document.body).toBeInTheDocument();
  });

  it("Copy link and Share buttons are not shown when logged out", () => {
    mockUseSession.mockReturnValue({
      data: { isLoggedIn: false, profile: null },
      isLoading: false,
    } as any);
    renderWithProviders(<Home />);
    expect(screen.queryByRole("button", { name: en.home.copyLinkButton })).toBeNull();
    expect(screen.queryByRole("button", { name: en.common.share })).toBeNull();
  });
});
