import { describe, it, expect } from "bun:test";
import { waitFor } from "@testing-library/react";
import { server } from "@/test/msw/server";
import { mockRoute } from "@/test/msw/contract";
import { renderHookWithProviders } from "@/test/helpers/render";
import { useSearchQuery } from "../useSearchQuery";

const renderQuery = (q: string) =>
  renderHookWithProviders(() => useSearchQuery(q), { router: false }).result;

describe("useSearchQuery", () => {
  it("returns grouped results: data + help + actions", async () => {
    server.use(
      mockRoute("GET /api/search", ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        if (!q.toLowerCase().includes("mortgage")) return { results: [] };
        const mortgage = { kind: "committed_item" as const, id: "1", name: "Mortgage" };
        return {
          results: [
            { ...mortgage, subtitle: "Committed · Item", route: "/committed", focusId: "1" },
          ],
        };
      })
    );
    const result = renderQuery("mortgage");
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.groups.data[0]!.name).toBe("Mortgage");
  });

  it("returns empty groups when query is empty", () => {
    expect(renderQuery("").current.groups).toMatchObject({ data: [], help: [], actions: [] });
  });

  it("filters actions by label substring", async () => {
    server.use(mockRoute("GET /api/search", { results: [] }));
    const result = renderQuery("settings");
    await waitFor(() => expect(result.current.groups.actions.length).toBeGreaterThan(0));
    expect(result.current.groups.actions.some((a) => a.label.includes("Settings"))).toBe(true);
  });
});
