import type { QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import { purgeStaleQueries } from "./queryClient";

/**
 * Bring the client up to date after the active household changes (switch,
 * create, join, leave, delete, import): re-read the user, whose
 * `activeHouseholdId` moved, then purge every cached query so nothing from the
 * previous household is served.
 *
 * A failed user re-read is tolerated: the caches are purged regardless, and the
 * auth state resyncs on the next request.
 */
export async function refreshHouseholdContext(client: QueryClient): Promise<void> {
  const { accessToken, setUser } = useAuthStore.getState();
  if (accessToken) {
    try {
      const user = await api("GET /api/auth/me", { token: accessToken });
      setUser(user, accessToken);
    } catch {
      // Resyncs on the next request.
    }
  }
  purgeStaleQueries(client);
}
