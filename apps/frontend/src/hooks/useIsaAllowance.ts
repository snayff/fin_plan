import { useQuery } from "@tanstack/react-query";
import { getIsaAllowance } from "@/services/assets.service";
import { queryKeys } from "./queryKeys.js";

/** `enabled: false` skips the fetch, for a component that only needs it sometimes. */
export function useIsaAllowance({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.isaAllowance,
    queryFn: getIsaAllowance,
    staleTime: 60 * 1000,
    enabled,
  });
}
