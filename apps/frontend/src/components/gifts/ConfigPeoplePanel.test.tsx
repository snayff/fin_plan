import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { ConfigPeoplePanel } from "./ConfigPeoplePanel";

const createMock = mock(() => Promise.resolve({}));

const person = (
  id: string,
  name: string,
  memberId: string | null,
  planned: number,
  bought: number
) => ({
  id,
  name,
  memberId,
  notes: null,
  sortOrder: 0,
  plannedCount: planned,
  boughtCount: bought,
});

mock.module("@/hooks/useGifts", () => ({
  useConfigPeople: () => ({
    isLoading: false,
    data: [person("p1", "Mum", "m1", 2, 1), person("p2", "Dad", null, 1, 0)],
  }),
  useCreateGiftPerson: () => ({ mutate: createMock, isPending: false }),
  useUpdateGiftPerson: () => ({ mutate: mock(() => {}), isPending: false }),
  useDeleteGiftPerson: () => ({ mutate: mock(() => {}), isPending: false }),
}));

const renderPanel = (readOnly = false) =>
  render(<ConfigPeoplePanel readOnly={readOnly} year={2026} />);

describe("ConfigPeoplePanel", () => {
  it("renders the header, all people with counts, and three filter tabs", () => {
    renderPanel();
    expect(screen.getByText("People")).toBeInTheDocument();
    expect(screen.getByText("2 people")).toBeInTheDocument();
    expect(screen.getByText("Mum")).toBeInTheDocument();
    expect(screen.getByText("Dad")).toBeInTheDocument();
    expect(screen.getByText("2 planned")).toBeInTheDocument();
    expect(screen.getByText("1 bought")).toBeInTheDocument();
    const filterButtons = screen
      .getAllByRole("button")
      .filter((b) => /^(All|Household|Non-household)\s/.test(b.textContent ?? ""));
    expect(filterButtons).toHaveLength(3);
  });

  it("filters to household-linked when filter set to household", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /^household/i }));
    expect(screen.getByText("Mum")).toBeInTheDocument();
    expect(screen.queryByText("Dad")).toBeNull();
  });

  it("shows + Add button and invokes create on submit", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /\+ Add/i }));
    const input = screen.getByPlaceholderText(/e\.g\. Mum/i);
    fireEvent.change(input, { target: { value: "Sis" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(createMock).toHaveBeenCalledWith({ name: "Sis" });
  });

  it("hides add button and delete in readOnly mode", () => {
    renderPanel(true);
    expect(screen.queryByRole("button", { name: /\+ Add/i })).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
  });
});
