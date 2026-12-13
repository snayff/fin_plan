import { describe, it, expect, beforeEach } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";

const api = mockApi({
  "GET /api/gifts/state": { mode: "synced", year: 2026, people: [] },
  "GET /api/gifts/people/:id": { person: { id: "p1" }, allocations: [] },
  "GET /api/gifts/upcoming": { callouts: {}, groups: [] },
});

const { useGiftsState, useGiftPerson, useGiftsUpcoming } = await import("./useGifts");
const { queryKeys } = await import("./queryKeys");

function wrapper({ children }: { children: any }) {
  const qc = createQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => api.mockClear());

describe("queryKeys.gifts", () => {
  it("namespace is 'gifts'", () => {
    expect(queryKeys.gifts.state(2026)[0]).toBe("gifts");
  });

  it("state key includes year", () => {
    expect(queryKeys.gifts.state(2026)).toEqual(["gifts", "state", 2026]);
  });

  it("person key includes id and year", () => {
    expect(queryKeys.gifts.person("p1", 2026)).toEqual(["gifts", "person", "p1", 2026]);
  });
});

describe("useGiftsState", () => {
  it("queries getState with the year", async () => {
    const { result } = renderHook(() => useGiftsState(2026), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/gifts/state", { query: { year: 2026 } });
  });
});

describe("useGiftPerson", () => {
  it("queries getPerson with id and year", async () => {
    const { result } = renderHook(() => useGiftPerson("p1", 2026), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/gifts/people/:id", {
      params: { id: "p1" },
      query: { year: 2026 },
    });
  });
});

describe("useGiftsUpcoming", () => {
  it("queries getUpcoming with year", async () => {
    const { result } = renderHook(() => useGiftsUpcoming(2026), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/gifts/upcoming", { query: { year: 2026 } });
  });
});
