import { describe, it, expect } from "bun:test";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { GlossaryPopoverProvider } from "./GlossaryPopoverContext";
import { GlossaryTermMarker } from "./GlossaryTermMarker";

function renderMarker(entryId = "waterfall") {
  return renderWithProviders(
    <GlossaryPopoverProvider>
      <p>
        The <GlossaryTermMarker entryId={entryId}>Waterfall</GlossaryTermMarker> model is central.
      </p>
    </GlossaryPopoverProvider>,
    { initialEntries: ["/overview"] }
  );
}

describe("GlossaryTermMarker", () => {
  it("renders children with dotted underline span", () => {
    renderMarker();
    const trigger = screen.getByText("Waterfall");
    expect(trigger.tagName).toBe("SPAN");
    expect(trigger.className).toContain("border-dotted");
  });

  it("shows the popover (without a Learn more link) after mouseenter and closes it on Escape", async () => {
    renderMarker();
    fireEvent.mouseEnter(screen.getByText("Waterfall"));
    // The popover opens after a 150ms hover delay.
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/income at the top/i)).toBeTruthy();
    expect(screen.queryByText("Learn more")).toBeNull();
    // The Escape listener attaches in an effect after the dialog renders, so retry.
    await waitFor(() => {
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
