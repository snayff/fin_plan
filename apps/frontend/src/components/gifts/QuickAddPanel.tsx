import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useBulkUpsertAllocations,
  useCreateGiftEvent,
  useCreateGiftPerson,
  useQuickAddMatrix,
  useSetGiftBudget,
} from "@/hooks/useGifts";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import GhostAddButton from "@/components/tier/GhostAddButton";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { PanelState } from "@/components/common/PanelState";
import { AddGiftEventForm, AddGiftPersonForm } from "./GiftAddForms";

type Props = {
  year: number;
  readOnly: boolean;
  onDirtyChange?: (dirty: boolean) => void;
};

type AddForm = "person" | "event" | null;

export function QuickAddPanel({ year, readOnly, onDirtyChange }: Props) {
  const formatCurrency = useFormatCurrency();
  const matrix = useQuickAddMatrix(year);
  const bulk = useBulkUpsertAllocations();
  const setBudgetMutation = useSetGiftBudget();
  const createPerson = useCreateGiftPerson();
  const createEvent = useCreateGiftEvent();
  const [cells, setCells] = useState<Record<string, string>>({});
  const [initialCells, setInitialCells] = useState<Record<string, string>>({});
  const [initialized, setInitialized] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);

  // Inline add form state
  const [addForm, setAddForm] = useState<AddForm>(null);

  // Pre-populate cells from existing allocations once data loads
  useEffect(() => {
    if (matrix.data && !initialized) {
      const initial: Record<string, string> = {};
      for (const a of matrix.data.allocations) {
        if (a.planned > 0) {
          initial[`${a.personId}-${a.eventId}`] = String(a.planned);
        }
      }
      setCells(initial);
      setInitialCells(initial);
      setInitialized(true);
    }
  }, [matrix.data, initialized]);

  // Dirty tracking
  const isDirty = useMemo(() => {
    const allKeys = new Set([...Object.keys(cells), ...Object.keys(initialCells)]);
    for (const key of allKeys) {
      const current = cells[key] ?? "";
      const initial = initialCells[key] ?? "";
      if (current !== initial) return true;
    }
    return false;
  }, [cells, initialCells]);

  const prevDirtyRef = useRef(false);
  useEffect(() => {
    if (isDirty !== prevDirtyRef.current) {
      prevDirtyRef.current = isDirty;
      onDirtyChange?.(isDirty);
    }
  }, [isDirty, onDirtyChange]);

  // Guard browser navigation/refresh when dirty
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const people = matrix.data?.people ?? [];
  const events = matrix.data?.events ?? [];
  const budget = matrix.data?.budget;

  const [budgetInput, setBudgetInput] = useState<string | null>(null);
  const budgetDisplayValue = budgetInput ?? String(budget?.annual ?? 0);

  const saveBudget = () => {
    const parsed = parseFloat(budgetDisplayValue);
    if (Number.isNaN(parsed) || parsed < 0) return;
    if (parsed === (budget?.annual ?? 0)) {
      setBudgetInput(null);
      return;
    }
    setBudgetMutation.mutate({ year, data: { annualBudget: parsed } });
    setBudgetInput(null);
  };

  const set = (personId: string, eventId: string, value: string) =>
    setCells((prev) => ({ ...prev, [`${personId}-${eventId}`]: value }));

  const cellValue = (personId: string, eventId: string): number => {
    const raw = cells[`${personId}-${eventId}`];
    if (!raw) return 0;
    const n = parseFloat(raw);
    return Number.isNaN(n) ? 0 : n;
  };

  const rowTotal = (personId: string): number =>
    events.reduce((sum, e) => sum + cellValue(personId, e.id), 0);

  const colTotal = (eventId: string): number =>
    people.reduce((sum, p) => sum + cellValue(p.id, eventId), 0);

  const grandTotal = useMemo(
    () => people.reduce((sum, p) => sum + rowTotal(p.id), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cells, people, events]
  );

  const allocated = grandTotal;
  const activeBudget = parseFloat(budgetDisplayValue) || 0;
  const remaining = activeBudget - allocated;

  const save = () => {
    const payload = Object.entries(cells)
      .map(([key, value]) => {
        const [personId, eventId] = key.split("-");
        const planned = parseFloat(value);
        if (Number.isNaN(planned) || planned <= 0) return null;
        return { personId: personId!, eventId: eventId!, year, planned };
      })
      .filter(
        (c): c is { personId: string; eventId: string; year: number; planned: number } => c !== null
      );
    bulk.mutate(
      { cells: payload },
      {
        onSuccess: () => {
          const next: Record<string, string> = {};
          for (const [key, value] of Object.entries(cells)) {
            const n = parseFloat(value);
            if (!Number.isNaN(n) && n > 0) next[key] = String(n);
          }
          setCells(next);
          setInitialCells(next);
        },
      }
    );
  };

  const resetCells = useCallback(() => {
    setCells({});
    setInitialCells({});
    setInitialized(false);
  }, []);

  const handleCancel = () => {
    if (isDirty) {
      setShowDiscard(true);
    } else {
      resetCells();
    }
  };

  if (!matrix.data) {
    return (
      <PanelState query={matrix} variant="detail" errorMessage="Couldn't load the gift matrix." />
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-foreground/5">
        <h2 className="font-heading text-base font-bold text-foreground">Quick Add</h2>
        <p className="mt-0.5 text-2xs text-text-tertiary">
          {people.length} people · {events.length} events
        </p>
      </div>

      <div className="flex-1 flex flex-col gap-4 p-6 overflow-auto">
        {/* Helper text */}
        <div className="rounded-md border border-foreground/10 bg-foreground/[0.03] px-3.5 py-2.5 text-xs text-text-tertiary">
          Bulk-enter people, events, and planned amounts for {year}. Empty cells mean "no gift
          planned".
        </div>

        {/* Inline add buttons / forms */}
        {!readOnly && (
          <div className="flex flex-col gap-3">
            {/* Ghost buttons row */}
            {addForm === null && (
              <div className="flex gap-2">
                <GhostAddButton onClick={() => setAddForm("person")} label="+ Add person" />
                <GhostAddButton onClick={() => setAddForm("event")} label="+ Add event" />
              </div>
            )}

            {addForm === "person" && (
              <AddGiftPersonForm
                existingNames={people.map((p) => p.name)}
                onSubmit={(name) => {
                  createPerson.mutate({ name });
                  setAddForm(null);
                }}
                onCancel={() => setAddForm(null)}
              />
            )}

            {addForm === "event" && (
              <AddGiftEventForm
                onSubmit={(event) => {
                  createEvent.mutate(event);
                  setAddForm(null);
                }}
                onCancel={() => setAddForm(null)}
              />
            )}
          </div>
        )}

        {/* Matrix */}
        {people.length === 0 || events.length === 0 ? (
          <div className="rounded-md border border-foreground/10 px-4 py-8 text-center text-xs text-text-tertiary">
            {people.length === 0 && events.length === 0
              ? "Add people and events above to get started."
              : people.length === 0
                ? "Add people above to get started."
                : "Add events above to get started."}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-foreground/10 bg-foreground/[0.02]">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className="label-chart sticky left-0 z-10 bg-foreground/[0.04] px-4 py-3 text-left border-b border-foreground/10">
                    Person
                  </th>
                  {events.map((e) => (
                    <th
                      key={e.id}
                      className="label-chart bg-foreground/[0.04] px-2.5 py-3 text-right border-b border-foreground/10 whitespace-nowrap"
                    >
                      {e.name}
                    </th>
                  ))}
                  <th className="label-chart bg-foreground/[0.04] px-2.5 py-3 text-right border-b border-foreground/10 border-l border-foreground/10">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id} className="group hover:bg-foreground/[0.02]">
                    <td className="sticky left-0 z-10 bg-inherit px-4 py-0 text-ui font-medium text-foreground whitespace-nowrap border-b border-foreground/5">
                      {p.name}
                      {p.memberId && (
                        <span className="ml-1.5 inline-block rounded bg-page-accent/12 px-1.5 py-px text-4xs uppercase tracking-wider text-page-accent">
                          Household
                        </span>
                      )}
                    </td>
                    {events.map((e) => (
                      <td
                        key={e.id}
                        className="border-b border-foreground/5 border-l border-foreground/[0.04] p-0"
                      >
                        <input
                          type="number"
                          min={0}
                          step="any"
                          data-testid={`cell-${p.id}-${e.id}`}
                          aria-label={`Planned amount for ${p.name} × ${e.name}`}
                          disabled={readOnly}
                          placeholder="—"
                          value={cells[`${p.id}-${e.id}`] ?? ""}
                          onChange={(ev) => set(p.id, e.id, ev.target.value)}
                          className="w-full min-w-[64px] bg-transparent px-2.5 py-3 text-right font-mono text-xs tabular-nums text-foreground/70 placeholder:text-foreground/20 focus:bg-page-accent/8 focus:text-foreground focus:outline-none"
                        />
                      </td>
                    ))}
                    <td className="border-b border-foreground/5 border-l border-foreground/10 bg-foreground/[0.04] px-2.5 py-3 text-right font-mono text-xs tabular-nums text-foreground">
                      {rowTotal(p.id) > 0 ? formatCurrency(rowTotal(p.id)) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="label-chart sticky left-0 z-10 bg-foreground/[0.04] px-4 py-3 border-t border-foreground/10">
                    Total
                  </td>
                  {events.map((e) => (
                    <td
                      key={e.id}
                      className="bg-foreground/[0.04] px-2.5 py-3 text-right font-mono text-xs tabular-nums text-foreground/65 border-t border-foreground/10"
                    >
                      {colTotal(e.id) > 0 ? formatCurrency(colTotal(e.id)) : "—"}
                    </td>
                  ))}
                  <td className="bg-foreground/[0.04] px-2.5 py-3 text-right font-mono text-xs font-semibold tabular-nums text-foreground border-t border-foreground/10 border-l border-foreground/10">
                    {grandTotal > 0 ? formatCurrency(grandTotal) : "—"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Summary strip */}
        {budget && (
          <div className="flex gap-7 rounded-lg border border-foreground/10 bg-foreground/[0.02] px-5 py-3.5">
            <div className="flex flex-col gap-0.5">
              <span className="label-chart">Budget</span>
              <div className="flex items-center gap-0.5">
                <span className="font-mono text-ui-lg font-semibold tabular-nums text-text-tertiary">
                  £
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  disabled={readOnly}
                  aria-label="Budget"
                  value={budgetDisplayValue}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  onBlur={saveBudget}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveBudget();
                  }}
                  className="w-24 bg-transparent font-mono text-ui-lg font-semibold tabular-nums text-foreground border-b border-foreground/20 focus:border-page-accent/60 focus:outline-none py-0"
                />
              </div>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="label-chart">Currently allocated</span>
              <span className="font-mono text-ui-lg font-semibold tabular-nums text-foreground">
                {formatCurrency(allocated)}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="label-chart">Remaining</span>
              <span className="font-mono text-ui-lg font-semibold tabular-nums text-foreground">
                {formatCurrency(remaining)}
              </span>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-md bg-foreground/[0.06] border border-foreground/10 px-3 py-1.5 text-xs text-foreground/65 hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={readOnly || bulk.isPending}
            className="rounded-md bg-primary/15 border border-primary/40 px-3 py-1.5 text-xs text-page-accent hover:bg-primary/25"
          >
            Save
          </button>
        </div>
      </div>

      {/* Discard confirmation */}
      <ConfirmDialog
        isOpen={showDiscard}
        onClose={() => setShowDiscard(false)}
        onConfirm={() => {
          setShowDiscard(false);
          resetCells();
        }}
        title="Discard changes?"
        message="You have unsaved changes. Discard them?"
        confirmText="Discard"
        variant="warning"
      />
    </div>
  );
}
