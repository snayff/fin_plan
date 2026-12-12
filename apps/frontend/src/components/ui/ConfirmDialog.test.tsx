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

describe("ConfirmDialog", () => {
  it("is an alert dialog named by its title and described by its message", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Delete thing" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove thing?" });
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
    expect(
      document.getElementById(dialog.getAttribute("aria-describedby")!)?.textContent
    ).toContain("permanently removed");
  });

  it("puts initial focus on Cancel, the safe choice", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Delete thing" }));
    await screen.findByRole("alertdialog");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Cancel"));
  });

  it("traps focus inside the dialog", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Delete thing" }));
    const dialog = await screen.findByRole("alertdialog");
    for (let i = 0; i < 4; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it("closes on Escape and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Delete thing" });
    await user.click(trigger);
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("returns focus to the trigger after confirming", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Delete thing" });
    await user.click(trigger);
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("stays open after confirm until the parent closes it", async () => {
    const user = userEvent.setup();
    const onConfirm = mock(() => Promise.reject(new Error("nope")));
    render(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Delete thing" }));
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    // The action failed, so the parent never closed it.
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("disables confirm while loading or when confirmDisabled is set", () => {
    const { rerender } = render(
      <ConfirmDialog
        isOpen
        onClose={() => {}}
        onConfirm={() => {}}
        title="t"
        message="m"
        isLoading
        loadingText="Working..."
      />
    );
    expect((screen.getByRole("button", { name: "Working..." }) as HTMLButtonElement).disabled).toBe(
      true
    );
    rerender(
      <ConfirmDialog
        isOpen
        onClose={() => {}}
        onConfirm={() => {}}
        title="t"
        message="m"
        confirmDisabled
      />
    );
    expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(
      true
    );
  });

  it("calls onClose once from Cancel", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<ConfirmDialog isOpen onClose={onClose} onConfirm={() => {}} title="t" message="m" />);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
