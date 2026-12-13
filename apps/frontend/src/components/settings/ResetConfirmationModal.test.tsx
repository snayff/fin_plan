import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { ResetConfirmationModal } from "./ResetConfirmationModal";

describe("ResetConfirmationModal", () => {
  it("lists subs needing reassignment, marks empty subs as removed, and cancels", () => {
    const onCancel = mock(() => {});
    render(
      <ResetConfirmationModal
        isOpen
        nonDefaultSubs={[
          { id: "sub-custom", tier: "income", name: "Custom Income", itemCount: 2 },
          { id: "sub-empty", tier: "committed", name: "Empty Custom", itemCount: 0 },
        ]}
        defaultDestinations={{
          income: [{ id: "sub-other-i", name: "Other" }],
          committed: [{ id: "sub-other-c", name: "Other" }],
          discretionary: [{ id: "sub-other-d", name: "Other" }],
        }}
        onConfirm={mock(() => {})}
        onCancel={onCancel}
        isLoading={false}
      />
    );
    expect(screen.getByText(/Custom Income/)).toBeDefined();
    expect(screen.getByText(/2 items/i)).toBeDefined();
    expect(screen.getByText(/will be removed/i)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalled();
  });
});
