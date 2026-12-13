import { describe, it, expect } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { AutoSaveField } from "./AutoSaveField";

type Props = React.ComponentProps<typeof AutoSaveField>;

const renderField = (status: Props["status"], errorMessage: string | null = null) =>
  renderWithProviders(
    <AutoSaveField label="Name" status={status} errorMessage={errorMessage}>
      <input aria-label="name-input" />
    </AutoSaveField>
  );

describe("AutoSaveField", () => {
  it("renders label and children", () => {
    renderField("idle");
    expect(screen.getByText("Name")).toBeTruthy();
    expect(screen.getByLabelText("name-input")).toBeTruthy();
  });

  it("shows a saved flash and sets data-status for pulse styling when saved", () => {
    const { container } = renderField("saved");
    expect(screen.getByText(/saved/i)).toBeTruthy();
    expect(container.querySelector('[data-status="saved"]')).toBeTruthy();
  });

  it("shows inline error text when status is error", () => {
    renderField("error", "Couldn't save — try again");
    expect(screen.getByRole("alert").textContent).toBe("Couldn't save — try again");
  });
});
