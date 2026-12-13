import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";

// Mock @dnd-kit/sortable since it needs DndContext
mock.module("@dnd-kit/sortable", () => ({
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: () => {},
    transform: null,
    transition: null,
    isDragging: false,
  }),
}));

mock.module("@dnd-kit/utilities", () => ({
  CSS: { Transform: { toString: () => undefined } },
}));

const { SubcategoryRow } = await import("./SubcategoryRow");

function renderRow(o: { isLocked?: boolean; isOther?: boolean } = {}) {
  const onNameChange = mock(() => {});
  const onRemove = mock(() => {});
  render(
    <SubcategoryRow
      id="sub-1"
      name="Housing"
      isLocked={false}
      isOther={false}
      onNameChange={onNameChange}
      onRemove={onRemove}
      {...o}
    />
  );
  return { onNameChange, onRemove, input: screen.getByDisplayValue("Housing") };
}

describe("SubcategoryRow", () => {
  it("renders an editable input wired to onNameChange and a remove button wired to onRemove", () => {
    const { input, onNameChange, onRemove } = renderRow();
    expect(input).toBeEnabled();
    fireEvent.change(input, { target: { value: "Accommodation" } });
    expect(onNameChange).toHaveBeenCalledWith("Accommodation");
    fireEvent.click(screen.getByTestId("remove-sub"));
    expect(onRemove).toHaveBeenCalled();
  });

  it.each([
    ["Other", { isOther: true }],
    ["locked", { isLocked: true }],
  ])("renders read-only with no remove button for a %s subcategory", (_label, o) => {
    const { input } = renderRow(o);
    expect(input).toBeDisabled();
    expect(screen.queryByTestId("remove-sub")).toBeNull();
  });
});
