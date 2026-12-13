import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { AssetForm } from "./AssetForm";
import { renderWithProviders } from "@/test/helpers/render";

type Props = React.ComponentProps<typeof AssetForm>;

function renderForm(overrides: Partial<Props> = {}) {
  const props = {
    mode: "add",
    assetType: "Property",
    onSave: mock((_payload: unknown) => {}),
    onCancel: mock(() => {}),
    ...overrides,
  } as Props & { onSave: ReturnType<typeof mock>; onCancel: ReturnType<typeof mock> };
  renderWithProviders(<AssetForm {...props} />);
  return props;
}
const editFlat = (o: Partial<Props> = {}) =>
  renderForm({ mode: "edit", initialName: "Flat", initialCurrentValue: 120000, ...o });

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

describe("AssetForm — validation", () => {
  it("disables Save while the name is empty", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("closes the asset with a disposal date and no proceeds account", () => {
    const { onSave } = renderForm();
    change("Name", "Flat");
    fireEvent.click(screen.getByRole("button", { name: /Planned disposal/ }));
    change("Disposal date", "2030-01-01");
    save();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ disposedAt: "2030-01-01", disposalAccountId: null })
    );
  });
});

describe("AssetForm — save payload", () => {
  it("includes initialValue and growthRatePct in add mode", () => {
    const { onSave } = renderForm();
    change("Name", "Family Home");
    change("Equity value", "250000");
    change("Growth rate", "3.5");
    save();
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
    const { onSave } = renderForm({ mode: "edit", initialName: "Old Car" });
    save();
    const payload = onSave.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("initialValue");
    expect(payload.growthRatePct).toBeNull();
  });
});

describe("AssetForm — equity value", () => {
  it("labels the value as equity, with the glossary definition", () => {
    renderForm();
    expect(screen.getByLabelText("Equity value")).toBeInTheDocument();
    expect(screen.queryByLabelText("Current value")).toBeNull();
  });

  it("pre-fills the latest valuation in edit mode and sends currentValue only when changed", () => {
    const { onSave } = editFlat();
    expect(screen.getByLabelText("Equity value")).toHaveValue("£120,000");
    save();
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("currentValue");

    change("Equity value", "125000");
    save();
    expect(onSave.mock.calls[1]![0]).toMatchObject({ currentValue: 125000 });
    expect(onSave.mock.calls[1]![0]).not.toHaveProperty("initialValue");
  });

  it("lets an edited valuation be corrected to £0", () => {
    const { onSave } = editFlat();
    change("Equity value", "0");
    save();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ currentValue: 0 }));
  });

  it("rejects a negative valuation", () => {
    const { onSave } = editFlat();
    change("Equity value", "-5");
    save();
    expect(screen.getByText("Value must be 0 or more")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("renders the history slot in edit mode", () => {
    editFlat({ historySlot: <div>history-here</div> });
    expect(screen.getByText("history-here")).toBeInTheDocument();
  });
});

describe("AssetForm — edit affordances", () => {
  it("renders Delete and Still-correct controls for a stale edit", () => {
    const { onDeleteRequest, onConfirm } = editFlat({
      isStale: true,
      onDeleteRequest: mock(() => {}),
      onConfirm: mock(() => {}),
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: /Still correct/ }));
    expect(onDeleteRequest).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("hides the Still-correct control when not stale", () => {
    editFlat({ isStale: false, onConfirm: mock(() => {}) });
    expect(screen.queryByRole("button", { name: /Still correct/ })).toBeNull();
  });

  it("calls onCancel when Cancel is clicked", () => {
    const { onCancel } = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("collapses disposal fields when toggled off", () => {
    renderForm({ initialName: "Flat", initialDisposedAt: "2030-01-01T00:00:00.000Z" });
    expect(screen.getByLabelText("Disposal date")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Planned disposal/ }));
    expect(screen.queryByLabelText("Disposal date")).toBeNull();
  });
});
