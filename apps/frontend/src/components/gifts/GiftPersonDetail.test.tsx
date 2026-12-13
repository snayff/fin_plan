import { describe, it, expect, mock, beforeEach } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { GiftPersonDetail } from "./GiftPersonDetail";

const upsertMock = mock(() => Promise.resolve({}));
const allocation = (o: Record<string, unknown>) => ({
  giftPersonId: "p1",
  eventIsLocked: true,
  year: 2026,
  spent: null,
  status: "planned",
  notes: null,
  dateMonth: null,
  dateDay: null,
  resolvedMonth: null,
  resolvedDay: null,
  ...o,
});
mock.module("@/hooks/useGifts", () => ({
  useGiftPerson: () => ({
    data: {
      person: {
        id: "p1",
        name: "Mum",
        notes: null,
        sortOrder: 0,
        isHouseholdMember: false,
        plannedCount: 1,
        boughtCount: 0,
        plannedTotal: 50,
        spentTotal: 0,
        hasOverspend: false,
      },
      allocations: [
        allocation({
          id: "a1",
          giftEventId: "e1",
          eventName: "Christmas",
          eventDateType: "shared",
          planned: 50,
          resolvedMonth: 12,
          resolvedDay: 25,
        }),
        allocation({
          id: null,
          giftEventId: "e2",
          eventName: "Birthday",
          eventDateType: "personal",
          planned: 0,
        }),
      ],
    },
    isLoading: false,
  }),
  useUpsertAllocation: () => ({ mutate: upsertMock, isPending: false }),
}));

const renderDetail = (onBack = () => {}) =>
  renderWithProviders(
    <GiftPersonDetail personId="p1" year={2026} onBack={onBack} readOnly={false} />
  );

beforeEach(() => upsertMock.mockClear());

describe("GiftPersonDetail", () => {
  it("renders breadcrumb and event cards, flagging the personal-date event missing a date", () => {
    renderDetail();
    expect(screen.getByRole("button", { name: "People" })).toBeInTheDocument();
    expect(screen.getByText("Mum")).toBeInTheDocument();
    expect(screen.getByText("Christmas")).toBeInTheDocument();
    expect(screen.getByText("Birthday")).toBeInTheDocument();
    expect(screen.getByText(/needs date/i)).toBeInTheDocument();
    expect(screen.getByText(/pick the day and month below/i)).toBeInTheDocument();
  });

  it("calls onBack when breadcrumb clicked", () => {
    const onBack = mock(() => {});
    renderDetail(onBack);
    fireEvent.click(screen.getByTestId("gifts-breadcrumb-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("blurring spent input triggers upsertAllocation with bought transition", () => {
    renderDetail();
    const spentInput = screen.getByTestId("spent-input-a1");
    fireEvent.change(spentInput, { target: { value: "45" } });
    fireEvent.blur(spentInput);
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({ personId: "p1", eventId: "e1", year: 2026, data: { spent: 45 } })
    );
  });

  it("offers day + month pickers only for personal-date events", () => {
    renderDetail();
    expect(screen.getByTestId("date-fields-e2")).toBeInTheDocument();
    expect(screen.queryByTestId("date-fields-a1")).toBeNull();
    expect(screen.getByLabelText("Birthday day")).toBeInTheDocument();
    expect(screen.getByLabelText("Birthday month")).toBeInTheDocument();
  });
});
