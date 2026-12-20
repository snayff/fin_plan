import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { SearchResultRow } from "./SearchResultRow";
import { SearchResultGroup } from "./SearchResultGroup";
import { useSearchQuery } from "./useSearchQuery";
import { useSearchRecents, type RecentEntry } from "./useSearchRecents";
import { isDesktopOnlyRoute, type PaletteAction } from "./actions";
import type { SearchResult } from "@finplan/shared";
import { destinationFor } from "./destinations";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
};

export function SearchPalette({ open, onOpenChange, userId }: Props) {
  const [query, setQuery] = useState("");
  const { groups, isPending, error, retry } = useSearchQuery(query);
  const { list: recents, push } = useSearchRecents(userId);
  const navigate = useNavigate();

  const close = () => {
    setQuery("");
    onOpenChange(false);
  };

  const navigateTo = (route: string, params?: Record<string, string>) => {
    const search = params ? `?${new URLSearchParams(params).toString()}` : "";
    navigate(`${route}${search}`);
    close();
  };

  const selectData = (r: SearchResult) => {
    const { route, params } = destinationFor(r);
    push({
      kind: "data",
      id: r.id,
      label: r.name,
      subtitle: r.subtitle,
      route,
      focusId: r.focusId,
      params,
    });
    navigateTo(route, params);
  };

  const selectHelp = (h: { id: string; title: string; subtitle: string }) => {
    push({
      kind: "help",
      id: h.id,
      label: h.title,
      subtitle: h.subtitle,
      route: "/help",
    });
    navigateTo("/help", { entry: h.id });
  };

  const selectAction = (a: PaletteAction) => {
    push({
      kind: a.kind === "create" ? "create" : "nav",
      id: a.id,
      label: a.label,
      subtitle: a.kind === "create" ? "Action · Create" : "Action · Navigate",
      route: a.route,
      addParam: a.addParam,
    });
    navigateTo(a.route, a.addParam ? { add: a.addParam } : undefined);
  };

  const selectRecent = (r: RecentEntry) => {
    if (r.kind === "data" && r.params) return navigateTo(r.route, r.params);
    if (r.kind === "data" && r.focusId) return navigateTo(r.route, { focus: r.focusId });
    if (r.kind === "help") return navigateTo(r.route, { entry: r.id });
    if (r.kind === "create" && r.addParam) return navigateTo(r.route, { add: r.addParam });
    return navigateTo(r.route);
  };

  const isEmptyQuery = query.trim().length === 0;
  const hasAnyResults =
    groups.data.length > 0 || groups.help.length > 0 || groups.actions.length > 0;

  // The highlighted row follows the top result. Help matches list at once and
  // data results arrive later above them; cmdk only moves the highlight when
  // the highlighted row goes away, so Enter would pick a lower row.
  const topValue = isEmptyQuery
    ? recents[0]
      ? `recent::${recents[0].kind}::${recents[0].id}`
      : ""
    : error
      ? "search-error-retry"
      : groups.data[0]
        ? `data::${groups.data[0].kind}::${groups.data[0].id}`
        : groups.help[0]
          ? `help::${groups.help[0].id}`
          : groups.actions[0]
            ? `action::${groups.actions[0].id}`
            : "";
  const [selected, setSelected] = useState(topValue);
  // Reset in render, not an effect, so a new top row and its highlight appear
  // together and Enter can never land in between. Also on reopen: the palette
  // stays mounted while closed, so last time's highlight would otherwise stay.
  const selectionKey = open ? topValue : null;
  const [lastSelectionKey, setLastSelectionKey] = useState(selectionKey);
  if (selectionKey !== lastSelectionKey) {
    setLastSelectionKey(selectionKey);
    if (selectionKey !== null) setSelected(selectionKey);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-background/60 backdrop-blur-[1px]" />
        {/* Mobile: full-viewport overlay. Desktop: top-anchored
            command-palette card. Both flow input → results so the iOS/Android
            keyboard expansion doesn't reorder content. See
            docs/5. built/ui/universal-search/universal-search-spec.md
            § Mobile (amended). */}
        <Dialog.Content
          className="fixed left-0 right-0 top-0 z-50 mx-auto h-[100dvh] w-screen max-w-none md:h-auto md:max-w-3xl"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          {/* Matching happens server-side (data) and in useSearchQuery (help,
              actions). cmdk's own fuzzy filter would match the query against
              each row's internal `value` key and hide real results. */}
          <Command
            label="Universal search"
            shouldFilter={false}
            value={selected}
            onValueChange={setSelected}
            className="flex h-full flex-col overflow-hidden border border-foreground/10 bg-background shadow-lg md:h-auto md:rounded-b-md"
          >
            <div className="border-b border-foreground/5 px-3 py-2">
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Search..."
                className="w-full bg-transparent text-base text-foreground outline-none md:text-sm"
                autoFocus
              />
            </div>
            <Command.List className="min-h-0 flex-1 overflow-y-auto md:max-h-[60vh]">
              {isEmptyQuery ? (
                recents.length === 0 ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="px-3 py-6 text-xs text-foreground/50"
                  >
                    Start typing to search…
                  </div>
                ) : (
                  <SearchResultGroup heading="Recent">
                    {recents.map((r) => (
                      <SearchResultRow
                        key={`${r.kind}:${r.id}`}
                        value={`recent::${r.kind}::${r.id}`}
                        title={r.label}
                        subtitle={r.subtitle}
                        onSelect={() => selectRecent(r)}
                        desktopOnly={isDesktopOnlyRoute(r.route)}
                      />
                    ))}
                  </SearchResultGroup>
                )
              ) : (
                <>
                  {/* Status rows: only one shows. "No results" waits until the
                      data request has settled without error, so a failure or
                      a slow response never reads as a genuine miss. */}
                  <div role="status" aria-live="polite">
                    {error ? (
                      <Command.Item
                        value="search-error-retry"
                        onSelect={retry}
                        className="flex cursor-pointer items-center justify-between rounded-sm px-3 py-2 text-xs data-[selected=true]:bg-foreground/[0.06]"
                      >
                        <span className="text-foreground/70">Search unavailable</span>
                        <span className="text-foreground/50">Try again</span>
                      </Command.Item>
                    ) : !hasAnyResults && isPending ? (
                      <p className="px-3 py-6 text-xs text-foreground/50">Searching…</p>
                    ) : !hasAnyResults ? (
                      <p className="px-3 py-6 text-xs text-foreground/50">No results</p>
                    ) : null}
                  </div>
                  <SearchResultGroup heading="Data" hidden={groups.data.length === 0}>
                    {groups.data.map((r) => (
                      <SearchResultRow
                        key={`data::${r.kind}::${r.id}`}
                        value={`data::${r.kind}::${r.id}`}
                        title={r.name}
                        subtitle={r.subtitle}
                        onSelect={() => selectData(r)}
                        desktopOnly={isDesktopOnlyRoute(destinationFor(r).route)}
                      />
                    ))}
                  </SearchResultGroup>
                  <SearchResultGroup heading="Help" hidden={groups.help.length === 0}>
                    {groups.help.map((h) => (
                      <SearchResultRow
                        key={`help::${h.id}`}
                        value={`help::${h.id}`}
                        title={h.title}
                        subtitle={h.subtitle}
                        onSelect={() => selectHelp(h)}
                        desktopOnly
                      />
                    ))}
                  </SearchResultGroup>
                  <SearchResultGroup heading="Actions" hidden={groups.actions.length === 0}>
                    {groups.actions.map((a) => (
                      <SearchResultRow
                        key={`action::${a.id}`}
                        value={`action::${a.id}`}
                        title={a.label}
                        subtitle={a.kind === "create" ? "Action · Create" : "Action · Navigate"}
                        onSelect={() => selectAction(a)}
                        desktopOnly={a.desktopOnly}
                      />
                    ))}
                  </SearchResultGroup>
                </>
              )}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
