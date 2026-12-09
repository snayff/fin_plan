import { useQuery } from "@tanstack/react-query";
import { getIsaAllowance } from "@/services/assets.service";
import { queryKeys } from "./queryKeys.js";

export function useIsaAllowance() {
  return useQuery({
    queryKey: queryKeys.isaAllowance,
    queryFn: getIsaAllowance,
    staleTime: 60 * 1000,
  });
}
