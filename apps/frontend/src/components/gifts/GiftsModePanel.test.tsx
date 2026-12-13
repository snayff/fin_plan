import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { GiftsModePanel } from "./GiftsModePanel";

mock.module("./GiftPersonDetail", () => ({
  GiftPersonDetail: ({ personId }: any) => <div data-testid="detail">detail-{personId}</div>,
}));
mock.module("./GiftPersonList", () => ({
  GiftPersonList: ({ people, onSelect }: any) => (
    <ul>
      {people.map((p: any) => (
        <li key={p.id}>
          <button data-testid={`row-${p.id}`} onClick={() => onSelect(p.id)}>
            {p.name}
          </button>
        </li>
      ))}
    </ul>
  ),
}));

describe("GiftsModePanel", () => {
  const people = [{ id: "p1", name: "Mum" }] as any;

  it("renders the list initially, then drills into detail on row click", async () => {
    render(<GiftsModePanel people={people} year={2026} readOnly={false} />);
    expect(screen.queryByTestId("detail")).toBeNull();
    fireEvent.click(screen.getByTestId("row-p1"));
    expect(await screen.findByTestId("detail")).toHaveTextContent("detail-p1");
  });
});
