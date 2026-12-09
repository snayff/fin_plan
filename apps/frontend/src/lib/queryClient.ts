import {
  MutationCache,
  QueryClient,
  type DefaultOptions,
  type QueryKey,
} from "@tanstack/react-query";
import { showError } from "./toast";

/**
 * What a mutation declares so the shared handlers below can act for it.
 *
 * - `errorMessage`: the toast shown when the mutation fails. The error's own
 *   message wins when it has one; this is the fallback. Leave it out when the
 *   caller reports the failure itself (an inline form error, say).
 * - `invalidates`: query keys (usually prefixes from `queryKeys`) refreshed
 *   when the mutation settles, success or failure. Settling covers optimistic
 *   updates too: after a failed write the cache is re-read from the server.
 *   Keys that depend on the mutation's variables stay in the hook's own
 *   `onSuccess`/`onSettled`.
 */
export type FinplanMutationMeta = {
  errorMessage?: string;
  invalidates?: readonly QueryKey[];
};

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: FinplanMutationMeta;
  }
}

/** Narrow an unknown thrown value to its numeric statusCode, if present. */
function statusCodeOf(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const code = (error as { statusCode: unknown }).statusCode;
    return typeof code === "number" ? code : undefined;
  }
  return undefined;
}

/** The error's own message when it has a non-empty one, else the fallback. */
export function errorMessageOf(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === "string" && message.trim() !== "") return message;
  }
  return fallback;
}

/**
 * Purge cached query data after the active household context changes
 * (switch, leave, delete, import). Queries without active observers are
 * removed outright so data from the previous household cannot be served
 * from cache; queries currently on screen are invalidated and refetch
 * under the new context.
 */
export function purgeStaleQueries(client: QueryClient): void {
  client.removeQueries({ type: "inactive" });
  void client.invalidateQueries();
}

/**
 * The shared mutation handlers. They run for every mutation, before its own
 * callbacks, so a hook-level `onError` (a rollback, say) can no longer replace
 * the session-expiry handling by accident.
 */
function createMutationCache(getClient: () => QueryClient): MutationCache {
  return new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (statusCodeOf(error) === 401) {
        // The API client already tried a token refresh; the session is gone.
        void import("../stores/authStore").then(({ useAuthStore }) => {
          useAuthStore.getState().setUnauthenticated();
          window.location.href = "/login";
        });
        return;
      }
      const fallback = mutation.meta?.errorMessage;
      if (fallback !== undefined) showError(errorMessageOf(error, fallback));
    },
    onSettled: (_data, _error, _variables, _context, mutation) => {
      const keys = mutation.meta?.invalidates;
      if (!keys) return;
      const client = getClient();
      for (const queryKey of keys) void client.invalidateQueries({ queryKey });
    },
  });
}

/**
 * A client with the app's defaults and shared mutation handlers. Tests pass
 * their own `defaultOptions` (no retries, say) so they run the same handlers
 * as the app.
 */
export function createQueryClient({
  defaultOptions: overrides = {},
}: { defaultOptions?: DefaultOptions } = {}): QueryClient {
  const client: QueryClient = new QueryClient({
    mutationCache: createMutationCache(() => client),
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        // Don't retry on 401 (token refresh is handled by the API client) or 429 (rate limited — retrying amplifies the problem)
        retry: (failureCount, error: unknown) => {
          const statusCode = statusCodeOf(error);
          return statusCode !== 401 && statusCode !== 429 && failureCount < 1;
        },
        staleTime: 5 * 60 * 1000, // 5 minutes
        ...overrides.queries,
      },
      mutations: { ...overrides.mutations },
    },
  });
  return client;
}

export const queryClient = createQueryClient();
