import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/apiClient";
import * as authService from "../../api/authService";
import * as settingsService from "../../api/settingsService";
import { en } from "../../lib/i18n/en";
import Responses from "../../pages/Responses";
import { renderWithProviders } from "../testUtils";

vi.mock("../../api/authService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/authService")>()),
  useSession: vi.fn(),
}));
vi.mock("../../api/settingsService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/settingsService")>()),
  useUserSettings: vi.fn(),
}));

const copy = en.responsesPage;
const DID = "did:plc:alice";
const RESPONSE = {
  rkey: "3k1",
  question: "Tabs or spaces?",
  answer: "Spaces.",
  post: `at://${DID}/app.bsky.feed.post/3k1`,
  createdAt: "2026-12-30T10:00:00Z",
};

const fetchPosts = vi.fn();
const get = vi.spyOn(apiClient, "get");
const remove = vi.spyOn(apiClient, "delete");
const post = vi.spyOn(apiClient, "post");

function mockSession(data: object | undefined, isLoading = false) {
  vi.mocked(authService.useSession).mockReturnValue({ data, isLoading } as any);
}

function mockSettings(data?: object) {
  vi.mocked(settingsService.useUserSettings).mockReturnValue({ data } as any);
}

async function confirmRemoval() {
  fireEvent.click(await screen.findByRole("button", { name: copy.remove }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: copy.remove }));
}

describe("Responses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession({ isLoggedIn: true, did: DID, profile: { handle: "alice.test" } });
    mockSettings();
    get.mockResolvedValue({ available: true, responses: [RESPONSE] });
    remove.mockResolvedValue({ success: true });
    post.mockResolvedValue({ success: true });
    fetchPosts.mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchPosts);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks a signed-out visitor to log in", () => {
    mockSession({ isLoggedIn: false, did: null });
    renderWithProviders(<Responses />);
    expect(screen.getByText(copy.notLoggedInMessage)).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it("does not claim the visitor is signed out while the session loads", () => {
    mockSession(undefined, true);
    renderWithProviders(<Responses />);
    expect(screen.queryByText(copy.notLoggedInMessage)).not.toBeInTheDocument();
  });

  it("shows each question with its answer and a link to the post", async () => {
    renderWithProviders(<Responses />);
    const card = await screen.findByRole("article");
    expect(card).toHaveTextContent("Tabs or spaces?");
    expect(card).toHaveTextContent("Spaces.");
    expect(within(card).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\/bsky\.app\/profile\/.+\/post\/3k1$/)
    );
  });

  it("shows how the post is doing", async () => {
    fetchPosts.mockResolvedValue(
      Response.json({
        posts: [{ uri: RESPONSE.post, likeCount: 1204, repostCount: 1, replyCount: 2 }],
      })
    );
    renderWithProviders(<Responses />);
    expect(await screen.findByTitle(copy.likes)).toHaveTextContent("Likes 1,204");
    expect(screen.getByTitle(copy.reposts)).toHaveTextContent("Reposts 1");
    expect(screen.getByTitle(copy.replies)).toHaveTextContent("Replies 2");
  });

  it("says when Bluesky no longer has the post", async () => {
    fetchPosts.mockResolvedValue(Response.json({ posts: [] }));
    renderWithProviders(<Responses />);
    expect(await screen.findByText(copy.postUnavailable)).toBeInTheDocument();
  });

  it("does not call the post unavailable when Bluesky cannot be reached", async () => {
    renderWithProviders(<Responses />);
    await screen.findByRole("article");
    await waitFor(() => expect(fetchPosts).toHaveBeenCalled());
    expect(screen.queryByText(copy.postUnavailable)).not.toBeInTheDocument();
    expect(screen.queryByTitle(copy.likes)).not.toBeInTheDocument();
  });

  it("opens the post in the client the user picked", async () => {
    mockSettings({ defaultClient: "blacksky" });
    renderWithProviders(<Responses />);
    expect(await screen.findByRole("link")).toHaveTextContent(/blacksky/i);
  });

  it("leaves the link out when the post URI does not parse", async () => {
    get.mockResolvedValue({ available: true, responses: [{ ...RESPONSE, post: "nonsense" }] });
    renderWithProviders(<Responses />);
    await screen.findByRole("article");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("says when there is nothing answered yet", async () => {
    get.mockResolvedValue({ available: true, responses: [] });
    renderWithProviders(<Responses />);
    expect(await screen.findByText(copy.emptyTitle)).toBeInTheDocument();
  });

  it("says when the account has no space to keep responses in", async () => {
    get.mockResolvedValue({ available: false, responses: [] });
    renderWithProviders(<Responses />);
    expect(await screen.findByText(copy.unavailableTitle)).toBeInTheDocument();
  });

  it("reports a failed load", async () => {
    get.mockRejectedValue({ error: "RESPONSES_FETCH_FAILED", status: 500 });
    renderWithProviders(<Responses />);
    expect(await screen.findByText(en.errors.codes.RESPONSES_FETCH_FAILED)).toBeInTheDocument();
  });

  it.each([
    [false, copy.pin],
    [true, copy.unpin],
  ])("toggles a response whose pin is %s", async (pinned, label) => {
    get.mockResolvedValue({ available: true, responses: [{ ...RESPONSE, pinned }] });
    renderWithProviders(<Responses />);
    fireEvent.click(await screen.findByRole("button", { name: label }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/responses/3k1/pin", { pinned: !pinned })
    );
  });

  it("does not offer to remove a pinned response", async () => {
    get.mockResolvedValue({ available: true, responses: [{ ...RESPONSE, pinned: true }] });
    renderWithProviders(<Responses />);
    fireEvent.click(await screen.findByRole("button", { name: copy.unpinToRemove }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.remove })).not.toBeInTheDocument();
  });

  it("shows only the response being pinned as busy", async () => {
    post.mockReturnValue(new Promise(() => {}));
    get.mockResolvedValue({ available: true, responses: [RESPONSE, { ...RESPONSE, rkey: "3k2" }] });
    renderWithProviders(<Responses />);
    const [first, second] = await screen.findAllByRole("button", { name: copy.pin });
    fireEvent.click(first);
    await waitFor(() => expect(first).toBeDisabled());
    expect(second).toBeEnabled();
  });

  it("reports a failed pin", async () => {
    post.mockRejectedValue({ error: "RESPONSE_PIN_FAILED", status: 500 });
    renderWithProviders(<Responses />);
    fireEvent.click(await screen.findByRole("button", { name: copy.pin }));
    expect(await screen.findByText(en.errors.codes.RESPONSE_PIN_FAILED)).toBeInTheDocument();
  });

  it("refreshes the responses and their counts", async () => {
    renderWithProviders(<Responses />);
    const refresh = await screen.findByRole("button", { name: copy.refresh });
    await screen.findByRole("article");
    await waitFor(() => expect(refresh).toBeEnabled());
    get.mockClear();
    fetchPosts.mockClear();
    fireEvent.click(refresh);
    await waitFor(() => expect(get).toHaveBeenCalledWith("/responses"));
    await waitFor(() => expect(fetchPosts).toHaveBeenCalledTimes(1));
  });

  it("removes a response once confirmed", async () => {
    renderWithProviders(<Responses />);
    await confirmRemoval();
    await waitFor(() => expect(remove).toHaveBeenCalledWith("/responses/3k1"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("removes nothing when cancelled", async () => {
    renderWithProviders(<Responses />);
    fireEvent.click(await screen.findByRole("button", { name: copy.remove }));
    fireEvent.click(await screen.findByRole("button", { name: en.common.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(remove).not.toHaveBeenCalled();
  });

  it("reports a failed removal", async () => {
    remove.mockRejectedValue({ error: "RESPONSE_REMOVE_FAILED", status: 500 });
    renderWithProviders(<Responses />);
    await confirmRemoval();
    expect(await screen.findByText(en.errors.codes.RESPONSE_REMOVE_FAILED)).toBeInTheDocument();
  });
});
