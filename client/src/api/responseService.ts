import { useMutation, useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiClient, type ApiError } from "./apiClient";
import { queryClient } from "./queryClient";

/** An answered question, as the user's own inbox space keeps it. */
export interface PostedResponse {
  rkey: string;
  question: string;
  answer: string;
  post: string;
  createdAt: string;
}

export interface ResponsesResponse {
  /** False while the user's account server has no space to keep responses in. */
  available: boolean;
  responses: PostedResponse[];
}

export const responseKeys = {
  all: ["responses"] as const,
  list: (did: string) => [...responseKeys.all, did] as const,
};

export const responseService = {
  getResponses: (): Promise<ResponsesResponse> => apiClient.get<ResponsesResponse>("/responses"),

  removeResponse: (rkey: string): Promise<{ success: boolean }> =>
    apiClient.delete<{ success: boolean }>(`/responses/${encodeURIComponent(rkey)}`),
};

export function useResponses(did: string | null): UseQueryResult<ResponsesResponse, ApiError> {
  return useQuery<ResponsesResponse, ApiError>({
    queryKey: responseKeys.list(did ?? ""),
    queryFn: responseService.getResponses,
    enabled: !!did,
    // Answering a question on another page adds one behind this query's back.
    refetchOnMount: "always",
  });
}

export function useRemoveResponse() {
  return useMutation<{ success: boolean }, ApiError, string>({
    mutationFn: responseService.removeResponse,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: responseKeys.all }),
  });
}
