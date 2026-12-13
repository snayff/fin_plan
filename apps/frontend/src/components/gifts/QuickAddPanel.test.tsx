import { describe, it, expect, mock, beforeEach } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";

const bulkMock = mock((_vars: unknown, options?: { onSuccess?: () => void }) => {
  options?.onSuccess?.();
  return Promise.resolve({ count: 0 });
});
const createPersonMock = mock(() => {});
const createEventMock = mock(() => {});
const setBudgetMock = mock(() => {});

const fullMatrix = {
  people: [
    { id: "p1", name: "Mum", memberId: "m1" },
    { id: "p2", name: "Dad", memberId: null },
  ],
  events: [{ id: "e1", name: "Christmas" }],
  allocations: [{ personId: "p1", eventId: "e1", planned: 100 }],
  budget: { annual: 2400, currentPlanned: 100 },
};
// A single unlinked person with no allocations, for the add-form and budget tests.
const formsMatrix = {
  people: [{ id: "p1", name: "Mum", memberId: null }],
  events: [{ id: "e1", name: "Christmas" }],
  allocations: [],
  budget: { annual: 2400, currentPlanned: 0 },
};
let matrix: typeof fullMatrix | typeof formsMatrix = fullMatrix;

mock.module("@/hooks/useGifts", () => ({
  useQuickAddMatrix: () => ({ isLoading: false, data: matrix }),
  useBulkUpsertAllocations: () => ({ mutate: bulkMock, isPending: false }),
  useSetGiftBudget: () => ({ mutate: setBudgetMock, isPending: false }),
  useCreateGiftPerson: () => ({ mutate: createPersonMock, isPending: false }),
  useCreateGiftEvent: () => ({ mutate: createEventMock, isPending: false }),
}));

const { QuickAddPanel } = await import("./QuickAddPanel");

const renderPanel = (props: { readOnly?: boolean; onDirtyChange?: (d: boolean) => void } = {}) =>
  renderWithProviders(<QuickAddPanel year={2026} readOnly={false} {...props} />);
const PERSON_PLACEHOLDER = "e.g. Mum, Best friend";
/** The inline add form's button is the first in the DOM (the bottom actions row has one too). */
const firstButton = (name: string) => screen.getAllByRole("button", { name })[0]!;

beforeEach(() => {
  for (const m of [bulkMock, createPersonMock, createEventMock, setBudgetMock]) m.mockClear();
});

describe("QuickAddPanel — matrix", () => {
  beforeEach(() => {
    matrix = fullMatrix;
  });

  it("renders the matrix, header counts, allocations, household badge, totals and budget strip", () => {
    renderPanel();
    expect(screen.getByText("Mum")).toBeInTheDocument();
    expect(screen.getByText("Dad")).toBeInTheDocument();
    expect(screen.getByText("Christmas")).toBeInTheDocument();
    expect(screen.getByText("2 people · 1 events")).toBeInTheDocument();
    expect((screen.getByTestId("cell-p1-e1") as HTMLInputElement).value).toBe("100");
    expect(screen.getByText("Household")).toBeInTheDocument();
    // £100 appears in Mum's row total, column total, and grand total
    expect(screen.getAllByText("£100").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/budget/i)).toBeInTheDocument();
  });

  it("saves cells with non-zero planned values and clears dirty state", () => {
    const onDirtyChange = mock((_dirty: boolean) => {});
    renderPanel({ onDirtyChange });
    fireEvent.change(screen.getByTestId("cell-p2-e1"), { target: { value: "50" } });
    expect(onDirtyChange.mock.calls.at(-1)?.[0]).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(bulkMock).toHaveBeenCalledWith(
      expect.objectContaining({
        cells: expect.arrayContaining([
          expect.objectContaining({ personId: "p1", eventId: "e1", year: 2026, planned: 100 }),
          expect.objectContaining({ personId: "p2", eventId: "e1", year: 2026, planned: 50 }),
        ]),
      }),
      expect.objectContaining({ onSuccess: expect.any(Function) })
    );
    expect(onDirtyChange.mock.calls.at(-1)?.[0]).toBe(false);
  });
});

describe("QuickAddPanel — add forms, budget & discard", () => {
  beforeEach(() => {
    matrix = formsMatrix;
  });

  it("reveals the person form from the ghost button and saves a new person", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "+ Add person" }));
    const input = screen.getByPlaceholderText(PERSON_PLACEHOLDER);
    fireEvent.change(input, { target: { value: "Granny" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(createPersonMock).toHaveBeenCalledWith({ name: "Granny" });
  });

  it("rejects a duplicate person name with an inline error", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "+ Add person" }));
    fireEvent.change(screen.getByPlaceholderText(PERSON_PLACEHOLDER), {
      target: { value: "mum" },
    });
    fireEvent.click(firstButton("Save"));
    expect(screen.getByText(/already exists/)).toBeInTheDocument();
    expect(createPersonMock).not.toHaveBeenCalled();
  });

  it("disables Save until a name is entered and closes on Escape", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "+ Add person" }));
    expect(firstButton("Save")).toBeDisabled();
    fireEvent.keyDown(screen.getByPlaceholderText(PERSON_PLACEHOLDER), { key: "Escape" });
    expect(screen.queryByPlaceholderText(PERSON_PLACEHOLDER)).toBeNull();
  });

  it("reveals the event form and saves a personal-date event", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "+ Add event" }));
    fireEvent.change(screen.getByLabelText("Event name"), { target: { value: "Anniversary" } });
    fireEvent.click(firstButton("Save"));
    expect(createEventMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Anniversary", dateType: "personal" })
    );
  });

  it("cancels the event form without saving", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "+ Add event" }));
    fireEvent.click(firstButton("Cancel"));
    expect(screen.queryByLabelText("Event name")).toBeNull();
    expect(createEventMock).not.toHaveBeenCalled();
  });

  it("persists an edited budget on blur", () => {
    renderPanel();
    const budgetInput = screen.getByDisplayValue("2400");
    fireEvent.change(budgetInput, { target: { value: "3000" } });
    fireEvent.blur(budgetInput);
    expect(setBudgetMock).toHaveBeenCalledWith({ year: 2026, data: { annualBudget: 3000 } });
  });

  it("opens the discard dialog when cancelling with unsaved changes", async () => {
    renderPanel();
    fireEvent.change(screen.getByTestId("cell-p1-e1"), { target: { value: "75" } });
    // The bottom Cancel button (last in DOM) triggers the discard guard
    fireEvent.click(screen.getAllByRole("button", { name: "Cancel" }).at(-1)!);
    expect(await screen.findByText("Discard changes?")).toBeInTheDocument();
  });

  it("hides the add buttons and disables cells in read-only mode", () => {
    renderPanel({ readOnly: true });
    expect(screen.queryByRole("button", { name: "+ Add person" })).toBeNull();
    expect(screen.getByTestId("cell-p1-e1")).toBeDisabled();
  });
});
