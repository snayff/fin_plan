import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { EntityAvatar } from "./EntityAvatar";

describe("EntityAvatar", () => {
  it("shows initials, labelled with the name, when there is no image", () => {
    render(<EntityAvatar name="Jane Smith" />);
    const avatar = screen.getByLabelText("Jane Smith");
    expect(avatar.textContent).toBe("JS");
    expect(avatar.className).toContain("h-8 w-8");
  });

  it("shows the image when a URL is given", () => {
    render(<EntityAvatar name="Example Bank" imageUrl="/logos/example.svg" size="lg" />);
    const img = screen.getByRole("img", { name: "Example Bank" });
    expect(img.getAttribute("src")).toBe("/logos/example.svg");
    expect(img.className).toContain("h-12 w-12");
  });

  it("falls back to initials when the logo key is not in the library", () => {
    render(<EntityAvatar name="Energy Co" logoKey="unknown" size="sm" />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByLabelText("Energy Co").textContent).toBe("EC");
  });
});
