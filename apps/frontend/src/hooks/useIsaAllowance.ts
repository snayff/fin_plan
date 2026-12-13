import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "./queryKeys.js";

/** `enabled: false` skips the fetch, for a component that only needs it sometimes. */
export function useIsaAllowance({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.isaAllowance,
    queryFn: () => api("GET /api/assets/accounts/isa-allowance"),
    staleTime: 60 * 1000,
    enabled,
  });
}
