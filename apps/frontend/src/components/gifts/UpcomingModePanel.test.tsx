import { describe, it, expect, mock } from "bun:test";
import { render, screen } from "@testing-library/react";

const callout = (count: number, total: number) => ({ count, total });
const recipient = (personId: string, personName: string) => ({
  personId,
  personName,
  planned: 50,
  spent: null,
});

const populated = {
  callouts: {
    thisMonth: callout(1, 100),
    nextThreeMonths: callout(2, 250),
    restOfYear: callout(0, 0),
    dateless: callout(1, 50),
  },
  groups: [
    {
      month: 4,
      rows: [
        {
          eventId: "e1",
          eventName: "Mum's Birthday",
          eventDateType: "personal",
          day: 12,
          recipients: [recipient("p1", "Mum")],
          plannedTotal: 50,
          spentTotal: null,
        },
      ],
    },
    {
      month: 12,
      rows: [
        {
          eventId: "e2",
          eventName: "Christmas",
          eventDateType: "shared",
          day: 25,
          recipients: [recipient("p1", "Mum"), recipient("p2", "Dad")],
          plannedTotal: 100,
          spentTotal: null,
        },
      ],
    },
    { month: 0, rows: [] },
  ],
};
const empty = {
  callouts: {
    thisMonth: callout(0, 0),
    nextThreeMonths: callout(0, 0),
    restOfYear: callout(0, 0),
    dateless: callout(0, 0),
  },
  groups: [],
};
let data: typeof populated | typeof empty = populated;

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: { showPence: false } }),
}));
mock.module("@/hooks/useGifts", () => ({
  useGiftsUpcoming: () => ({ isLoading: false, data }),
}));
mock.module("@/components/ui/GhostedListEmpty", () => ({
  GhostedListEmpty: (props: any) => (
    <div data-testid="ghosted-list-empty">
      <span>{props.ctaHeading}</span>
      <span>{props.ctaText}</span>
      <button onClick={props.onCtaClick}>{props.ctaButtonLabel}</button>
    </div>
  ),
}));

const { UpcomingModePanel } = await import("./UpcomingModePanel");

describe("UpcomingModePanel", () => {
  it("renders the four callout cards and a shared event with inline recipients", () => {
    data = populated;
    render(<UpcomingModePanel year={2026} />);
    expect(screen.getByTestId("callout-thisMonth")).toHaveTextContent("£100");
    expect(screen.getByTestId("callout-nextThreeMonths")).toHaveTextContent("£250");
    expect(screen.getByTestId("callout-restOfYear")).toHaveTextContent("£0");
    expect(screen.getByTestId("callout-dateless")).toHaveTextContent("£50");
    expect(screen.getByText(/Christmas/)).toBeInTheDocument();
    expect(screen.getByText("Mum, Dad")).toBeInTheDocument();
  });

  it("renders a CTA when there are no upcoming events, wired to onNavigateToGifts", () => {
    data = empty;
    const onNavigate = mock(() => {});
    render(<UpcomingModePanel year={2026} onNavigateToGifts={onNavigate} />);
    expect(screen.getByTestId("ghosted-list-empty")).toBeInTheDocument();
    expect(screen.getByText("No upcoming gifts")).toBeInTheDocument();
    expect(screen.getByText("Plan gifts for your people to see them here.")).toBeInTheDocument();
    screen.getByText("Go to Gifts").click();
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
