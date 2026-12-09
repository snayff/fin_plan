import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { PanelState, type PanelQuery } from "./PanelState";

const query = <T,>(overrides: Partial<PanelQuery<T>>): PanelQuery<T> => ({
  data: undefined,
  isLoading: false,
  isError: false,
  refetch: () => {},
  ...overrides,
});

describe("PanelState", () => {
  it("shows a loading status while the query loads", () => {
    render(<PanelState query={query({ isLoading: true })} variant="right" />);
    expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  });

  it("shows the error with a Retry that refetches", () => {
    const refetch = mock(() => {});
    render(
      <PanelState
        query={query({ isError: true, refetch })}
        variant="detail"
        errorMessage="Couldn't load this person."
      />
    );
    expect(screen.getByRole("alert").textContent).toContain("Failed to load");
    expect(screen.getByText("Couldn't load this person.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("keeps showing loaded data when a background refetch fails", () => {
    render(
      <PanelState query={query({ data: ["a"], isError: true })} variant="right">
        {(rows) => <p>{rows.length} rows</p>}
      </PanelState>
    );
    expect(screen.getByText("1 rows")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders the empty state when isEmpty says so", () => {
    render(
      <PanelState
        query={query<string[]>({ data: [] })}
        variant="right"
        isEmpty={(rows) => rows.length === 0}
        empty={<p>Nothing yet</p>}
      >
        {() => <p>list</p>}
      </PanelState>
    );
    expect(screen.getByText("Nothing yet")).toBeTruthy();
    expect(screen.queryByText("list")).toBeNull();
  });

  it("renders the children with the data once loaded", () => {
    render(
      <PanelState query={query({ data: { name: "Jane" } })} variant="left">
        {(d) => <p>Hello {d.name}</p>}
      </PanelState>
    );
    expect(screen.getByText("Hello Jane")).toBeTruthy();
  });
});
