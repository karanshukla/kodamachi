import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../api/apiClient";
import { queryClient } from "../api/queryClient";
import { responseKeys, useRemoveResponse, useResponses } from "../api/responseService";

vi.mock("../api/apiClient", () => ({ apiClient: { get: vi.fn(), delete: vi.fn() } }));
vi.mock("../api/queryClient", () => ({ queryClient: { invalidateQueries: vi.fn() } }));

const DID = "did:plc:alice";
const HISTORY = { available: true, responses: [] };

function makeWrapper(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
}

describe("responseService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.get).mockResolvedValue(HISTORY);
    vi.mocked(apiClient.delete).mockResolvedValue({ success: true });
  });

  it("fetches the signed-in user's responses", async () => {
    const { result } = renderHook(() => useResponses(DID), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.data).toEqual(HISTORY));
    expect(apiClient.get).toHaveBeenCalledWith("/responses");
  });

  it("fetches nothing without a user", () => {
    renderHook(() => useResponses(null), { wrapper: makeWrapper() });
    expect(apiClient.get).not.toHaveBeenCalled();
  });

  it("refetches on mount even while the cached list is fresh", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(responseKeys.list(DID), HISTORY);
    renderHook(() => useResponses(DID), { wrapper: makeWrapper(client) });
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(1));
  });

  it("removes a response, then refreshes the list", async () => {
    const { result } = renderHook(() => useRemoveResponse(), { wrapper: makeWrapper() });
    await act(() => result.current.mutateAsync("3k/1"));
    expect(apiClient.delete).toHaveBeenCalledWith("/responses/3k%2F1");
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: responseKeys.all });
  });
});
