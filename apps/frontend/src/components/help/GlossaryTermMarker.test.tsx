import { describe, it, expect } from "bun:test";
import { screen, fireEvent, act } from "@testing-library/react";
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

  it("shows popover content after mouseenter", async () => {
    renderMarker();
    const trigger = screen.getByText("Waterfall");
    fireEvent.mouseEnter(trigger);
    // The popover opens after a 150ms hover delay.
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/income at the top/i)).toBeTruthy();
  });

  it("popover closes on Escape key", async () => {
    renderMarker();
    const trigger = screen.getByText("Waterfall");
    fireEvent.mouseEnter(trigger);
    await screen.findByRole("dialog");
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not show a Learn more link", async () => {
    renderMarker();
    const trigger = screen.getByText("Waterfall");
    fireEvent.mouseEnter(trigger);
    await screen.findByRole("dialog");
    expect(screen.queryByText("Learn more")).toBeNull();
  });
});
