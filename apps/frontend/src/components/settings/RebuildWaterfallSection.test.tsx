import { describe, it, expect, mock, beforeEach } from "bun:test";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockNavigate = mock(() => {});
const mockMutate = mock((_: unknown, opts?: { onSuccess?: () => void; onError?: () => void }) => {
  opts?.onSuccess?.();
});

mock.module("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
}));

mock.module("sonner", () => ({
  toast: { success: mock(() => {}), error: mock(() => {}) },
}));

mock.module("@/hooks/useWaterfall", () => ({
  useDeleteAllWaterfall: () => ({ mutate: mockMutate, isPending: false }),
}));

const { RebuildWaterfallSection } = await import("./RebuildWaterfallSection");

describe("RebuildWaterfallSection", () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockMutate.mockClear();
  });

  const openDialog = () => {
    render(<RebuildWaterfallSection />);
    fireEvent.click(screen.getByRole("button", { name: /rebuild from scratch/i }));
  };

  it("shows a confirmation dialog, then navigates to /waterfall after a confirmed reset", async () => {
    openDialog();
    expect(screen.getByText(/rebuild from scratch\?/i)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /yes, clear everything/i }));
    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith("/waterfall");
    });
  });

  it("closes dialog without navigating on cancel", () => {
    openDialog();
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockMutate).not.toHaveBeenCalled();
  });
});
