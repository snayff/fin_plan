import { describe, it, expect, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import AssetsPage from "../AssetsPage";

let _searchParams = new URLSearchParams();

mock.module("react-router-dom", () => ({
  useSearchParams: () => [_searchParams, (_next: URLSearchParams) => {}],
}));

const listQuery = () => ({
  data: [],
  isLoading: false,
  isError: false,
  refetch: async () => {},
});
const idle = () => ({ isPending: false, mutate: () => {}, mutateAsync: async () => {} });
const kindHooks = (create: () => unknown) => ({
  useByType: mock(listQuery),
  useCreate: mock(create),
  useUpdate: mock(idle),
  useDelete: mock(idle),
  useRecordBalance: mock(idle),
  useConfirm: mock(idle),
});
const holdingHooks = {
  asset: kindHooks(() => ({ isPending: false, mutateAsync: async () => {} })),
  account: kindHooks(idle),
};

mock.module("../../hooks/useAssets.js", () => ({
  useAssetsSummary: mock(() => ({ data: null, isLoading: false })),
  useAllAccounts: mock(() => ({ data: [], isLoading: false })),
  holdingHooks,
  holdingHooksFor: (kind: "asset" | "account") => holdingHooks[kind],
}));

mock.module("@/hooks/useSettings", () => ({
  useSettings: mock(() => ({ data: { showPence: false } })),
}));

mock.module("@/hooks/useHousehold", () => ({
  useHouseholdMembers: mock(() => ({ data: [], isLoading: false })),
}));

function renderAt(searchParams: URLSearchParams) {
  _searchParams = searchParams;
  const qc = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AssetsPage />
    </QueryClientProvider>
  );
}

describe("AssetsPage ?add=<kind>", () => {
  it("opens the add-asset form when navigated with ?add=asset", () => {
    renderAt(new URLSearchParams("add=asset"));
    // AssetForm renders an aria-label="Name" input when isAddingItem=true
    expect(screen.getByLabelText("Name")).toBeTruthy();
  });

  it("does not show the add form when no ?add param", () => {
    renderAt(new URLSearchParams());
    expect(screen.queryByLabelText("Name")).toBeNull();
  });
});
