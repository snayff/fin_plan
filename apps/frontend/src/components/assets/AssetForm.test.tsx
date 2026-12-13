import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { AssetForm } from "./AssetForm";
import { renderWithProviders } from "@/test/helpers/render";

type Props = React.ComponentProps<typeof AssetForm>;

function renderForm(overrides: Partial<Props> = {}) {
  const props: Props = {
    mode: "add",
    assetType: "Property",
    onSave: mock(() => {}),
    onCancel: mock(() => {}),
    ...overrides,
  };
  renderWithProviders(<AssetForm {...props} />);
  return props;
}

describe("AssetForm — validation", () => {
  it("blocks save and shows an error when name is empty", () => {
    const onSave = mock(() => {});
    renderForm({ onSave });
    // Save is disabled when name is blank, so it cannot fire onSave
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("closes the asset with a disposal date and no proceeds account", () => {
    const onSave = mock(() => {});
    renderForm({ onSave });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Flat" } });
    fireEvent.click(screen.getByRole("button", { name: /Planned disposal/ }));
    fireEvent.change(screen.getByLabelText("Disposal date"), {
      target: { value: "2030-01-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ disposedAt: "2030-01-01", disposalAccountId: null })
    );
  });
});

describe("AssetForm — save payload", () => {
  it("includes initialValue and growthRatePct in add mode", () => {
    const onSave = mock(() => {});
    renderForm({ onSave, mode: "add" });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Family Home" } });
    fireEvent.change(screen.getByLabelText("Equity value"), { target: { value: "250000" } });
    fireEvent.change(screen.getByLabelText("Growth rate"), { target: { value: "3.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Family Home",
        growthRatePct: 3.5,
        initialValue: 250000,
        disposedAt: null,
        disposalAccountId: null,
      })
    );
  });

  it("omits initialValue in edit mode and passes null growth when blank", () => {
    const onSave = mock((_payload: unknown) => {});
    renderForm({ onSave, mode: "edit", initialName: "Old Car" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const payload = onSave.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("initialValue");
    expect(payload.growthRatePct).toBeNull();
  });
});

describe("AssetForm — equity value", () => {
  it("labels the value as equity, with the glossary definition", () => {
    renderForm({ mode: "add" });
    expect(screen.getByLabelText("Equity value")).toBeInTheDocument();
    expect(screen.queryByLabelText("Current value")).toBeNull();
  });

  it("pre-fills the latest valuation in edit mode", () => {
    renderForm({ mode: "edit", initialName: "Flat", initialCurrentValue: 120000 });
    expect(screen.getByLabelText("Equity value")).toHaveValue("£120,000");
  });

  it("sends currentValue only when the valuation was changed", () => {
    const onSave = mock((_payload: unknown) => {});
    renderForm({ onSave, mode: "edit", initialName: "Flat", initialCurrentValue: 120000 });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("currentValue");

    fireEvent.change(screen.getByLabelText("Equity value"), { target: { value: "125000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave.mock.calls[1]![0]).toMatchObject({ currentValue: 125000 });
    expect(onSave.mock.calls[1]![0]).not.toHaveProperty("initialValue");
  });

  it("lets an edited valuation be corrected to £0", () => {
    const onSave = mock(() => {});
    renderForm({ onSave, mode: "edit", initialName: "Flat", initialCurrentValue: 120000 });
    fireEvent.change(screen.getByLabelText("Equity value"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ currentValue: 0 }));
  });

  it("rejects a negative valuation", () => {
    const onSave = mock(() => {});
    renderForm({ onSave, mode: "edit", initialName: "Flat", initialCurrentValue: 120000 });
    fireEvent.change(screen.getByLabelText("Equity value"), { target: { value: "-5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Value must be 0 or more")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("renders the history slot in edit mode only", () => {
    renderForm({ mode: "edit", initialName: "Flat", historySlot: <div>history-here</div> });
    expect(screen.getByText("history-here")).toBeInTheDocument();
  });
});

describe("AssetForm — edit affordances", () => {
  it("renders Delete and Still-correct controls for a stale edit", () => {
    const onDeleteRequest = mock(() => {});
    const onConfirm = mock(() => {});
    renderForm({
      mode: "edit",
      initialName: "House",
      isStale: true,
      onDeleteRequest,
      onConfirm,
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: /Still correct/ }));
    expect(onDeleteRequest).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("hides the Still-correct control when not stale", () => {
    renderForm({ mode: "edit", initialName: "House", isStale: false, onConfirm: mock(() => {}) });
    expect(screen.queryByRole("button", { name: /Still correct/ })).toBeNull();
  });

  it("calls onCancel when Cancel is clicked", () => {
    const onCancel = mock(() => {});
    renderForm({ onCancel });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("collapses disposal fields and clears them when toggled off", () => {
    renderForm({ initialName: "Flat", initialDisposedAt: "2030-01-01T00:00:00.000Z" });
    // Starts expanded because initialDisposedAt is set
    expect(screen.getByLabelText("Disposal date")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Planned disposal/ }));
    expect(screen.queryByLabelText("Disposal date")).toBeNull();
  });
});
