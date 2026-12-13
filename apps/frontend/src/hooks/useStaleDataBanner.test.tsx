import { describe, it, expect } from "bun:test";
import { act, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { renderHookWithProviders } from "@/test/helpers/render";
import { useStaleDataBanner } from "./useStaleDataBanner";

// useStaleDataBanner subscribes to the react-query QueryCache and flips a banner
// flag on when any query transitions to `error`, and off again when any query
// transitions to `success`. We drive real query state transitions through a
// real QueryClient so the cache-subscription behaviour is exercised end-to-end.

const render = () => renderHookWithProviders(() => useStaleDataBanner(), { router: false });

/** Drive a query to a terminal state by running its fetch through the client. */
async function runQuery(client: QueryClient, key: string, ok: boolean) {
  await act(async () => {
    await client
      .fetchQuery({
        queryKey: [key],
        queryFn: () => (ok ? Promise.resolve({ ok: true }) : Promise.reject(new Error(key))),
        retry: false,
      })
      // fetchQuery rejects on error — the cache is still updated to `error`.
      .catch(() => {});
  });
}

describe("useStaleDataBanner", () => {
  it("does not show the banner initially, nor when only successful queries run", async () => {
    const { result, queryClient } = render();
    expect(result.current.showBanner).toBe(false);
    expect(result.current.erroredAt).toBeNull();

    await runQuery(queryClient, "ok", true);
    // QueryCache delivers events to subscribers synchronously during the fetch;
    // one more act() flush commits any state update they caused.
    await act(async () => {});
    expect(result.current.showBanner).toBe(false);
    expect(result.current.erroredAt).toBeNull();
  });

  it("shows the banner (with an erroredAt Date) on error, and clears it on a later success", async () => {
    const { result, queryClient } = render();

    await runQuery(queryClient, "q1", false);
    await waitFor(() => expect(result.current.showBanner).toBe(true));
    expect(result.current.erroredAt).toBeInstanceOf(Date);

    await runQuery(queryClient, "q2", true);
    await waitFor(() => expect(result.current.showBanner).toBe(false));
    expect(result.current.erroredAt).toBeNull();
  });

  it("unsubscribes from the cache on unmount (no throw after teardown)", async () => {
    const { result, unmount, queryClient } = render();
    unmount();
    // Firing a post-unmount error must not throw or affect the last-read value.
    await runQuery(queryClient, "after-unmount", false);
    expect(result.current.showBanner).toBe(false);
  });
});
