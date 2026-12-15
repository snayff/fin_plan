import { describe, it, expect, mock } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";
import { renderWithProviders } from "@/test/helpers/render";

const sub = (id: string, name: string, sortOrder: number) => ({
  id,
  householdId: "hh-1",
  tier: "income",
  name,
  sortOrder,
  isLocked: false,
  isDefault: true,
});
const mockSubcategories = [
  sub("sub-salary", "Salary", 0),
  sub("sub-div", "Dividends", 1),
  sub("sub-other", "Other", 2),
];

mockApi({
  "GET /api/waterfall/subcategories/:tier": mockSubcategories,
  "GET /api/waterfall/subcategories/:tier/counts": { "sub-salary": 2, "sub-div": 1 },
  "PUT /api/waterfall/subcategories/:tier": mockSubcategories,
});

mock.module("@/stores/authStore", () => {
  const fn = mock((selector: any) => selector({ user: { id: "u1", activeHouseholdId: "hh-1" } }));
  (fn as any).setState = mock(() => {});
  (fn as any).getState = mock(() => ({ user: { id: "u1", activeHouseholdId: "hh-1" } }));
  return { useAuthStore: fn };
});

// Mock dnd-kit to avoid complex DnD setup in tests
mock.module("@dnd-kit/core", () => ({
  DndContext: ({ children }: any) => createElement("div", null, children),
  closestCenter: () => {},
  KeyboardSensor: class {},
  PointerSensor: class {},
  useSensor: () => ({}),
  useSensors: () => [],
}));

mock.module("@dnd-kit/sortable", () => ({
  SortableContext: ({ children }: any) => createElement("div", null, children),
  sortableKeyboardCoordinates: () => {},
  verticalListSortingStrategy: {},
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: () => {},
    transform: null,
    transition: null,
    isDragging: false,
  }),
}));

mock.module("@dnd-kit/modifiers", () => ({
  restrictToVerticalAxis: {},
}));

mock.module("@dnd-kit/utilities", () => ({
  CSS: { Transform: { toString: () => undefined } },
}));

mock.module("sonner", () => ({
  toast: { success: mock(() => {}), error: mock(() => {}) },
}));

const { SubcategoriesSection } = await import("./SubcategoriesSection");

describe("SubcategoriesSection", () => {
  it("renders tier tabs, the active tab's rows, capacity, and a disabled Save", async () => {
    renderWithProviders(<SubcategoriesSection />);
    await waitFor(() => expect(screen.getByDisplayValue("Salary")).toBeDefined());
    expect(screen.getByRole("tab", { name: /income/i })).toBeDefined();
    expect(screen.getByRole("tab", { name: /committed/i })).toBeDefined();
    expect(screen.getByRole("tab", { name: /discretionary/i })).toBeDefined();
    expect(screen.getByDisplayValue("Dividends")).toBeDefined();
    expect(screen.getByDisplayValue("Other")).toBeDefined();
    expect(screen.getByText(/3 of 7/)).toBeDefined();
    expect(screen.getByRole("button", { name: /save/i })).toBeDisabled();
  });
});
