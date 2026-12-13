import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { ConfigModePanel } from "./ConfigModePanel";

mock.module("./ConfigPeoplePanel", () => ({
  ConfigPeoplePanel: () => <div data-testid="people-panel" />,
}));
mock.module("./ConfigEventsPanel", () => ({
  ConfigEventsPanel: () => <div data-testid="events-panel" />,
}));
mock.module("./ConfigPlannerModePanel", () => ({
  ConfigPlannerModePanel: () => <div data-testid="mode-panel" />,
}));
mock.module("./QuickAddPanel", () => ({
  QuickAddPanel: () => <div data-testid="quickadd-panel" />,
}));

const renderPanel = () =>
  render(<ConfigModePanel currentMode="synced" readOnly={false} year={2026} annualBudget={1200} />);

describe("ConfigModePanel", () => {
  it("renders the drill rows", () => {
    renderPanel();
    expect(screen.getByText(/people/i)).toBeInTheDocument();
    expect(screen.getByText(/events/i)).toBeInTheDocument();
    expect(screen.getByText(/^mode$/i)).toBeInTheDocument();
    expect(screen.getByText(/quick add/i)).toBeInTheDocument();
  });

  it.each([
    [/people/i, "people-panel"],
    [/^mode$/i, "mode-panel"],
  ])("drills into %s", async (row, testId) => {
    renderPanel();
    fireEvent.click(screen.getByText(row));
    expect(await screen.findByTestId(testId)).toBeInTheDocument();
  });
});
