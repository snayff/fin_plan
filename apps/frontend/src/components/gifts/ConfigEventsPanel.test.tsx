import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { ConfigEventsPanel } from "./ConfigEventsPanel";

// The panel reads ?focus= for search deep links, so it needs a router.
const renderPanel = () => renderWithProviders(<ConfigEventsPanel readOnly={false} />);

const createMock = mock(() => Promise.resolve({}));

mock.module("@/hooks/useGifts", () => ({
  useConfigEvents: () => ({
    isLoading: false,
    data: [
      {
        id: "e1",
        name: "Christmas",
        dateType: "shared",
        isLocked: true,
        dateMonth: 12,
        dateDay: 25,
      },
      {
        id: "e2",
        name: "Wedding",
        dateType: "personal",
        isLocked: false,
        dateMonth: null,
        dateDay: null,
      },
    ],
  }),
  useCreateGiftEvent: () => ({ mutate: createMock, isPending: false }),
  useDeleteGiftEvent: () => ({ mutate: mock(() => {}), isPending: false }),
}));

describe("ConfigEventsPanel", () => {
  it("groups locked and custom events; a locked event is not deletable", () => {
    renderPanel();
    expect(screen.getByText(/locked/i)).toBeInTheDocument();
    expect(screen.getByText(/custom/i)).toBeInTheDocument();
    expect(screen.getByTestId("event-row-e1").querySelector("button")).toBeNull();
  });

  it("shows add form when + Add event is clicked", () => {
    renderPanel();
    expect(screen.queryByLabelText(/event name/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /add event/i }));
    expect(screen.getByLabelText(/event name/i)).toBeInTheDocument();
  });

  it("create form submits with correct data for shared-date events", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /add event/i }));

    fireEvent.change(screen.getByLabelText(/event name/i), { target: { value: "Halloween" } });

    fireEvent.click(screen.getByLabelText(/date type/i));
    fireEvent.click(screen.getByText(/same date every year/i));

    fireEvent.click(screen.getByLabelText(/month/i));
    fireEvent.click(screen.getByText("October"));

    fireEvent.click(screen.getByLabelText(/day/i));
    fireEvent.click(screen.getByText("31"));

    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Halloween", dateType: "shared", dateMonth: 10, dateDay: 31 })
    );
  });
});
