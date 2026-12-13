import { useState } from "react";
import { useConfigEvents, useCreateGiftEvent, useDeleteGiftEvent } from "@/hooks/useGifts";
import GhostAddButton from "@/components/tier/GhostAddButton";
import { useFocusParam } from "@/features/search/useFocusParam";
import { GlossaryTermMarker } from "@/components/help/GlossaryTermMarker";
import type { GiftDateType } from "@finplan/shared";
import { AddGiftEventForm } from "./GiftAddForms";
import { PanelState } from "@/components/common/PanelState";

type Props = {
  readOnly: boolean;
  /** Open the add-event form on mount (search "Add gift event"). */
  initialAdding?: boolean;
};

/**
 * Fields of a gift-event config row consumed by this panel. Mirrors the
 * backend giftEventResponse contract; declared locally because the gifts
 * service layer is not yet fully typed.
 */
interface ConfigEvent {
  id: string;
  name: string;
  isLocked: boolean;
  dateType: GiftDateType;
  dateMonth: number | null;
  dateDay: number | null;
}

export function ConfigEventsPanel({ readOnly, initialAdding = false }: Props) {
  const { data, isLoading, isError, refetch } = useConfigEvents();
  // Search deep links arrive with ?focus=<eventId>; focus the row once events load.
  useFocusParam({ ready: !isLoading });
  const create = useCreateGiftEvent();
  const remove = useDeleteGiftEvent();
  const [showForm, setShowForm] = useState(initialAdding && !readOnly);

  if (!data) {
    return (
      <PanelState
        query={{ data, isLoading, isError, refetch }}
        variant="detail"
        errorMessage="Couldn't load events."
      />
    );
  }
  const locked = (data as ConfigEvent[]).filter((e) => e.isLocked);
  const custom = (data as ConfigEvent[]).filter((e) => !e.isLocked);

  const labelClass = "label-chart";

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-foreground/5">
        <div className="flex items-center gap-3">
          <h2 className="font-heading text-base font-bold text-foreground">Events</h2>
          <span className="text-xs text-text-tertiary">
            {data.length} {data.length === 1 ? "event" : "events"}
          </span>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-6">
        {/* Locked events */}
        <section>
          <h3 className={labelClass}>
            <GlossaryTermMarker entryId="gifts-locked-event">Locked</GlossaryTermMarker>
          </h3>
          <ul className="mt-2 divide-y divide-foreground/5">
            {locked.map((e) => (
              <li
                key={e.id}
                data-testid={`event-row-${e.id}`}
                data-search-focus={e.id}
                className="flex items-center justify-between py-2"
              >
                <span className="text-sm text-text-secondary">
                  <span aria-hidden className="mr-2 text-text-muted">
                    🔒
                  </span>
                  {e.name}
                </span>
                <span className="text-2xs text-text-muted">
                  {e.dateType === "shared" ? (
                    <GlossaryTermMarker entryId="gifts-shared-date">{`${e.dateMonth}/${e.dateDay}`}</GlossaryTermMarker>
                  ) : (
                    <GlossaryTermMarker entryId="gifts-personal-date">personal</GlossaryTermMarker>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Custom events */}
        <section className="mt-6">
          <h3 className={labelClass}>Custom</h3>
          <ul className="mt-2 divide-y divide-foreground/5">
            {custom.map((e) => (
              <li
                key={e.id}
                data-testid={`event-row-${e.id}`}
                data-search-focus={e.id}
                className="flex items-center justify-between py-2"
              >
                <span className="text-sm text-text-secondary">{e.name}</span>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => remove.mutate(e.id)}
                    className="text-xs text-text-muted hover:text-destructive transition-colors"
                  >
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>

          {/* Add event form */}
          {!readOnly && !showForm && (
            <div className="mt-3">
              <GhostAddButton onClick={() => setShowForm(true)} label="+ Add event" />
            </div>
          )}

          {!readOnly && showForm && (
            <AddGiftEventForm
              className="mt-3"
              onSubmit={(event) => {
                create.mutate(event);
                setShowForm(false);
              }}
              onCancel={() => setShowForm(false)}
            />
          )}
        </section>
      </div>
    </div>
  );
}
