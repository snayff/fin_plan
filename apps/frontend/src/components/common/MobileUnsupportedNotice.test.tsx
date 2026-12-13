import { describe, expect, test } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { MobileUnsupportedNotice } from "./MobileUnsupportedNotice";

describe("MobileUnsupportedNotice", () => {
  test("renders the page heading, default message, back button and data attributes", () => {
    renderWithProviders(<MobileUnsupportedNotice pageName="Household Settings" />);
    expect(screen.getByRole("heading", { name: "Household Settings" })).toBeInTheDocument();
    expect(screen.getByText(/best used on a larger screen/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /back/i })).toBeInTheDocument();
    // Data attributes for invariant tests.
    const notice = screen.getByTestId("mobile-unsupported-notice");
    expect(notice.dataset.pageName).toBe("Household Settings");
  });

  test("renders a custom message when provided", () => {
    renderWithProviders(
      <MobileUnsupportedNotice pageName="X" message="Bulk entry only on desktop." />
    );
    expect(screen.getByText("Bulk entry only on desktop.")).toBeInTheDocument();
  });
});
