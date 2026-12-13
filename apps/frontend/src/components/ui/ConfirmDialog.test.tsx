import { describe, it, expect, mock } from "bun:test";
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConfirmDialog from "./ConfirmDialog";

function Harness({
  onConfirm = () => {},
  closeOnConfirm = true,
}: {
  onConfirm?: () => void | Promise<unknown>;
  closeOnConfirm?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Delete thing
      </button>
      <ConfirmDialog
        isOpen={open}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          await onConfirm();
          if (closeOnConfirm) setOpen(false);
        }}
        title="Remove thing?"
        message="Thing will be permanently removed."
        confirmText="Remove"
        variant="danger"
      />
    </>
  );
}

/** Render the harness and open the dialog from its trigger. */
async function openDialog(props: Parameters<typeof Harness>[0] = {}) {
  const user = userEvent.setup();
  render(<Harness {...props} />);
  const trigger = screen.getByRole("button", { name: "Delete thing" });
  await user.click(trigger);
  const dialog = await screen.findByRole("alertdialog");
  return { user, trigger, dialog };
}

describe("ConfirmDialog", () => {
  it("is an alert dialog named by its title and described by its message", async () => {
    const { dialog } = await openDialog();
    expect(screen.getByRole("alertdialog", { name: "Remove thing?" })).toBe(dialog);
    const describedBy = dialog.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)?.textContent).toContain("permanently removed");
  });

  it("puts initial focus on Cancel, the safe choice", async () => {
    await openDialog();
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Cancel"));
  });

  it("traps focus inside the dialog", async () => {
    const { user, dialog } = await openDialog();
    for (let i = 0; i < 4; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it.each([
    ["on Escape", (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
    [
      "after confirming",
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole("button", { name: "Remove" })),
    ],
  ])("closes %s and returns focus to the trigger", async (_label, act) => {
    const { user, trigger } = await openDialog();
    await act(user);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("stays open after confirm until the parent closes it", async () => {
    const onConfirm = mock(() => Promise.reject(new Error("nope")));
    const { user } = await openDialog({ onConfirm });
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    // The action failed, so the parent never closed it.
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it.each([
    ["while loading", { isLoading: true, loadingText: "Working..." }, "Working..."],
    ["when confirmDisabled is set", { confirmDisabled: true }, "Confirm"],
  ])("disables confirm %s", (_label, props, name) => {
    render(
      <ConfirmDialog
        isOpen
        onClose={() => {}}
        onConfirm={() => {}}
        title="t"
        message="m"
        {...props}
      />
    );
    expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("calls onClose once from Cancel", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<ConfirmDialog isOpen onClose={onClose} onConfirm={() => {}} title="t" message="m" />);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
