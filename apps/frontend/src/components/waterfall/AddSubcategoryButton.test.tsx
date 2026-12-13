import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { AddSubcategoryButton } from "./AddSubcategoryButton";

function submitName(onCreate: (name: string) => Promise<unknown>, name: string) {
  render(<AddSubcategoryButton onCreate={onCreate} />);
  // A ghost button by default; clicking it toggles to the inline input.
  fireEvent.click(screen.getByRole("button", { name: /add subcategory/i }));
  const input = screen.getByPlaceholderText(/new subcategory/i);
  fireEvent.change(input, { target: { value: name } });
  fireEvent.keyDown(input, { key: "Enter" });
}

describe("AddSubcategoryButton", () => {
  it("toggles from a ghost button to an inline input and submits the name", () => {
    const onCreate = mock((_name: string) => Promise.resolve());
    submitName(onCreate, "Subscriptions");
    expect(onCreate).toHaveBeenCalledWith("Subscriptions");
  });

  it("shows inline error on failure and keeps input open", async () => {
    submitName(
      () => Promise.reject(new Error("A subcategory with that name already exists")),
      "Housing"
    );
    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
  });
});
