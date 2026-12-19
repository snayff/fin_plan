import { describe, it, expect, afterEach } from "bun:test";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import type { SearchResult } from "@finplan/shared";
import { server } from "@/test/msw/server";
import { mockError, mockRoute } from "@/test/msw/contract";
import { renderWithProviders } from "@/test/helpers/render";
import { SearchPalette } from "../SearchPalette";
import { SEARCH_RECENTS_STORAGE_PREFIX } from "../useSearchRecents";

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}

function renderPalette() {
  return renderWithProviders(
    <>
      <SearchPalette open onOpenChange={() => {}} userId="u-1" />
      <Routes>
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </>,
    { initialEntries: ["/overview"] }
  );
}

/** Serve `results` (or a handler), render the palette and type `query`. */
async function search(query: string, results?: SearchResult[]) {
  if (results) server.use(mockRoute("GET /api/search", { results }));
  const user = userEvent.setup();
  const view = renderPalette();
  await user.type(screen.getByRole("combobox"), query);
  return { user, view };
}

const currentUrl = () => new URL(`http://x${screen.getByTestId("location").textContent}`);

const result = (over: Partial<SearchResult>): SearchResult => ({
  id: "x1",
  name: "Holiday fund",
  subtitle: "Discretionary · Item",
  route: "/discretionary",
  focusId: "x1",
  kind: "discretionary_item",
  ...over,
});

describe("SearchPalette — destination scoping", () => {
  it.each([
    {
      label: "the result's subcategory",
      hit: result({ subcategoryId: "sub-hols" }),
      path: "/discretionary",
      param: ["subcategory", "sub-hols"],
    },
    {
      label: "the asset/account type",
      hit: result({ kind: "account", route: "/assets", name: "Rainy day pot", type: "Savings" }),
      path: "/assets",
      param: ["type", "Savings"],
    },
  ])("selects $label alongside the focus param", async ({ hit, path, param }) => {
    const { user } = await search(hit.name, [hit]);
    await user.click(await screen.findByText(hit.name));
    const url = currentUrl();
    expect(url.pathname).toBe(path);
    expect(url.searchParams.get("focus")).toBe("x1");
    expect(url.searchParams.get(param[0]!)).toBe(param[1]!);
  });

  it("re-opens a recent data result with the same scoping params", async () => {
    localStorage.clear();
    const { user, view } = await search("holiday", [result({ subcategoryId: "sub-hols" })]);
    await user.click(await screen.findByText("Holiday fund"));
    view.unmount();

    renderPalette();
    await user.click(await screen.findByText("Holiday fund")); // listed under Recent
    const url = currentUrl();
    expect(url.searchParams.get("subcategory")).toBe("sub-hols");
    expect(url.searchParams.get("focus")).toBe("x1");
  });
});

describe("SearchPalette — status states", () => {
  it("shows 'No results', announced to screen readers, when a query yields nothing", async () => {
    await search("zzz-no-match", []);
    const status = await screen.findByText(/No results/i);
    expect(status.closest("[aria-live]")).not.toBeNull();
  });

  it("shows an error row (not 'No results') when search fails, keeping other matches", async () => {
    server.use(mockError("GET /api/search", 500, "boom"));
    // "income" also matches the "Go to Income" action, which must still show.
    await search("income");
    expect(await screen.findByText(/search unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/No results/i)).toBeNull();
    expect(screen.getByText("Go to Income")).toBeInTheDocument();
  });

  it("retries from the error row", async () => {
    server.use(mockError("GET /api/search", 500, "boom"));
    const { user } = await search("salary");
    const errorRow = await screen.findByText(/search unavailable/i);
    // The search recovers; the retry must fetch again rather than reuse the error.
    const salary = result({ kind: "income_source", id: "i1", focusId: "i1", name: "Salary" });
    server.use(mockRoute("GET /api/search", { results: [salary] }));
    await user.click(errorRow);
    expect(await screen.findByText("Salary")).toBeInTheDocument();
    expect(screen.queryByText(/search unavailable/i)).toBeNull();
  });

  it("shows a searching state, not 'No results', while the request is in flight", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      mockRoute("GET /api/search", async () => {
        await gate;
        return { results: [] };
      })
    );
    await search("zzz-no-match");
    expect(await screen.findByText(/searching/i)).toBeInTheDocument();
    expect(screen.queryByText(/No results/i)).toBeNull();
    release();
    expect(await screen.findByText(/No results/i)).toBeInTheDocument();
  });
});

describe("SearchPalette — keyboard selection", () => {
  it("highlights the top result when data results arrive after help matches", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      mockRoute("GET /api/search", async () => {
        await gate;
        return {
          results: [
            result({ id: "c1", focusId: "c1", name: "Rent", subtitle: "Committed · Item" }),
          ],
        };
      })
    );
    const { user } = await search("rent");
    // Help matches are local, so they list first and take the highlight.
    const firstHelp = await screen.findByText("ISA Allowance");
    expect(firstHelp.closest("[role=option]")?.getAttribute("aria-selected")).toBe("true");

    release();
    const rent = await screen.findByText("Rent");
    expect(rent.closest("[role=option]")?.getAttribute("aria-selected")).toBe("true");

    await user.keyboard("{Enter}");
    expect(currentUrl().pathname).toBe("/discretionary"); // the result's route
    expect(currentUrl().searchParams.get("focus")).toBe("c1");
  });

  it("keeps a row the user moved to while the top result is unchanged", async () => {
    const { user } = await search("rent", [result({ id: "c1", name: "Rent" })]);
    await screen.findByText("Rent");
    await user.keyboard("{ArrowDown}");
    const options = screen.getAllByRole("option");
    expect(options[1]?.getAttribute("aria-selected")).toBe("true");
  });

  it("starts on the top row again when the palette reopens", async () => {
    const recent = (id: string, label: string) => ({
      kind: "nav",
      id,
      label,
      subtitle: "Page",
      route: `/${id}`,
    });
    localStorage.setItem(
      `${SEARCH_RECENTS_STORAGE_PREFIX}u-1`,
      JSON.stringify([recent("income", "Income"), recent("assets", "Assets")])
    );
    try {
      const user = userEvent.setup();
      const palette = (open: boolean) => (
        <SearchPalette open={open} onOpenChange={() => {}} userId="u-1" />
      );
      const view = renderWithProviders(palette(true));
      await screen.findByText("Assets");
      await user.keyboard("{ArrowDown}");
      expect(
        screen.getByText("Assets").closest("[role=option]")?.getAttribute("aria-selected")
      ).toBe("true");

      view.rerender(palette(false));
      view.rerender(palette(true));
      const income = await screen.findByText("Income");
      expect(income.closest("[role=option]")?.getAttribute("aria-selected")).toBe("true");
    } finally {
      localStorage.removeItem(`${SEARCH_RECENTS_STORAGE_PREFIX}u-1`);
    }
  });
});

describe("SearchPalette — desktop-only badges on mobile", () => {
  const originalMatchMedia = window.matchMedia;
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  function setViewport(mobile: boolean) {
    window.matchMedia = (media: string) =>
      ({
        matches: mobile,
        media,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList;
  }

  const gift = (kind: SearchResult["kind"], id: string, name: string) =>
    result({ kind, id, focusId: id, name, route: "/gifts" });
  const giftResults = [
    gift("gift_person", "gp1", "Gift recipient match"),
    gift("gift_event", "ge1", "Gift event match"),
    result({ id: "d1", focusId: "d1", name: "Gift wrap budget" }),
  ];

  const badgeIn = async (title: string) => {
    const row = (await screen.findByText(title)).closest<HTMLElement>("[cmdk-item]");
    if (!row) throw new Error(`no palette row for ${title}`);
    return within(row).queryByText(/desktop only/i);
  };

  it("badges gift results and gift actions, but not mobile-ready results", async () => {
    setViewport(true);
    await search("gift", giftResults);
    for (const title of [
      "Gift recipient match",
      "Gift event match",
      "Add gift recipient",
      "Add gift event",
      "Go to Gifts",
    ]) {
      expect(await badgeIn(title)).not.toBeNull();
    }
    expect(await badgeIn("Gift wrap budget")).toBeNull();
  });

  it("does not badge gift destinations on desktop", async () => {
    setViewport(false);
    await search("gift", giftResults);
    await screen.findByText("Gift recipient match");
    expect(screen.queryByText(/desktop only/i)).toBeNull();
  });
});
