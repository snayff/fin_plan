import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { ChangesCell } from "./ChangesCell";

type Changes = React.ComponentProps<typeof ChangesCell>["changes"];

describe("ChangesCell", () => {
  it.each([
    ["null", null],
    ["an empty array", []],
  ])("renders an em-dash when changes is %s", (_label, changes) => {
    const { container } = render(<ChangesCell changes={changes} action="UPDATE_ITEM" />);
    expect(container.textContent).toContain("—");
  });

  it.each<[string, Changes, string, string[]]>([
    [
      "only the humanized field and after value for CREATE_ actions",
      [{ field: "displayName", after: "Rent" }],
      "CREATE_ITEM",
      ["display Name", "Rent"],
    ],
    [
      "the struck-through before value for DELETE_ actions",
      [{ field: "name", before: "Old" }],
      "DELETE_ITEM",
      ["Old"],
    ],
    [
      "before → after for update actions",
      [{ field: "amount", before: 10, after: 20 }],
      "UPDATE_ITEM",
      ["10", "20", "→"],
    ],
    [
      "booleans as Yes/No",
      [{ field: "active", before: false, after: true }],
      "UPDATE_ITEM",
      ["No", "Yes"],
    ],
    ["empty values as a placeholder", [{ field: "notes", after: "" }], "CREATE_ITEM", ["(empty)"]],
    [
      "ISO datetimes as a friendly date",
      [{ field: "dueDate", after: "2026-03-15T00:00:00.000Z" }],
      "CREATE_ITEM",
      ["15 Mar 2026"],
    ],
  ])("shows %s", (_label, changes, action, texts) => {
    render(<ChangesCell changes={changes} action={action} />);
    for (const text of texts) expect(screen.getByText(text)).toBeTruthy();
  });
});
