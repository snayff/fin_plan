import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ACCOUNT_TYPE_LABELS, ASSET_TYPE_LABELS } from "@finplan/shared";
import { holdingHooksFor, useCloseAccount, useSetCurrentValue } from "../../hooks/useAssets.js";
import type { AccountItem, AssetItem } from "../../services/assets.service.js";
import { AssetAccountRow } from "./AssetAccountRow.js";
import type { AssetsSelection } from "./assetsSelection.js";
import { AssetForm } from "./AssetForm.js";
import { AccountForm } from "./AccountForm.js";
import { SavingsContributionNudge } from "./SavingsContributionNudge.js";
import { IsaAllowanceIndicator } from "./IsaAllowanceIndicator.js";
import GhostAddButton from "@/components/tier/GhostAddButton";
import { GhostedListEmpty } from "@/components/ui/GhostedListEmpty";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { PanelState } from "@/components/common/PanelState";
import { RightPanelHeader } from "@/components/common/RightPanelHeader";
import { useSettings, getStalenessMonths } from "@/hooks/useSettings";
import { useIsaAllowance } from "@/hooks/useIsaAllowance";
import { formatShortDate, isDisposed } from "@/utils/dates";
import { useFormatCurrency, useShowPence } from "@/hooks/useFormatCurrency";

/** What the asset and account forms save. Account-only fields are absent for assets. */
interface HoldingFormData {
  name: string;
  memberId: string | null;
  growthRatePct: number | null;
  monthlyContributionLimit?: number | null;
  isISA?: boolean;
  isaYearContribution?: number | null;
  disposedAt: string | null;
  disposalAccountId: string | null;
  initialValue?: number;
  initialValueDate?: string;
  /** Edit mode only: the edited value, sent only when it changed. */
  currentValue?: number;
}

type Props = AssetsSelection & { initialIsAdding?: boolean };

/** The copy and settings that differ between assets and accounts. */
const KIND_COPY = {
  asset: {
    noun: "asset",
    stalenessKey: "asset_item",
    loadError: (label: string) => `Couldn't load ${label} items.`,
    emptyHeading: (label: string) => `Add your first ${label}`,
    emptyText: "Track the current value of your assets.",
  },
  account: {
    noun: "account",
    stalenessKey: "account_item",
    loadError: (label: string) => `Couldn't load ${label} accounts.`,
    emptyHeading: (label: string) => `Add your first ${label} account`,
    emptyText: "Track the current value of your accounts.",
  },
} as const;

const EXPAND = {
  initial: { height: 0, opacity: 0 },
  animate: {
    height: "auto",
    opacity: 1,
    transition: { duration: 0.2, ease: [0.25, 1, 0.5, 1] as number[] },
  },
  exit: {
    height: 0,
    opacity: 0,
    transition: { duration: 0.2, ease: [0.25, 1, 0.5, 1] as number[] },
  },
};

/**
 * The right panel for one asset or account type: its holdings, the add form,
 * the disposed list and the delete confirmation. Accounts add the ISA and
 * savings extras.
 */
export function HoldingItemArea(props: Props) {
  const { kind, type, initialIsAdding } = props;
  const copy = KIND_COPY[kind];
  const hooks = holdingHooksFor(kind);

  // One fetch of every holding of this type; active and disposed are split
  // here by the same rule the server's active filter uses.
  const query = hooks.useByType(type, { includeDisposed: true });
  const allItems: (AssetItem | AccountItem)[] | undefined = query.data;
  const { data: settings } = useSettings();
  const formatCurrency = useFormatCurrency();
  const showPence = useShowPence();
  const staleness = getStalenessMonths(settings, copy.stalenessKey);
  // Accounts only: ISA rows flag a member forecast to go over the allowance.
  const { data: isaSummary } = useIsaAllowance({ enabled: kind === "account" });

  const [isAddingItem, setIsAddingItem] = useState(initialIsAdding ?? false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [disposedOpen, setDisposedOpen] = useState(false);

  const create = hooks.useCreate();
  const update = hooks.useUpdate();
  const remove = hooks.useDelete();
  const recordBalance = hooks.useRecordBalance();
  const confirm = hooks.useConfirm();
  const setCurrentValue = useSetCurrentValue(kind);
  const closeAccount = useCloseAccount();

  const label =
    props.kind === "asset" ? ASSET_TYPE_LABELS[props.type] : ACCOUNT_TYPE_LABELS[props.type];

  if (!allItems) {
    return <PanelState query={query} variant="right" errorMessage={copy.loadError(label)} />;
  }

  const items = allItems.filter((i) => !isDisposed(i.disposedAt));
  const disposedItems = allItems.filter((i) => isDisposed(i.disposedAt));
  const typeTotal = items.reduce((sum, i) => sum + i.currentBalance, 0);
  const deletingItem = allItems.find((i) => i.id === deletingId);

  const annualLimit = isaSummary?.annualLimit ?? 0;
  const isaOverForecastMemberIds = new Set(
    (kind === "account" ? (isaSummary?.byMember ?? []) : [])
      .filter((m) => m.used < annualLimit && m.forecastedYearTotal > annualLimit)
      .map((m) => m.memberId)
  );

  // Errors are reported by the global mutation handler (a toast); these only
  // keep the form open when a save fails.
  const run = async (action: () => Promise<unknown>, onDone: () => void) => {
    try {
      await action();
      onDone();
    } catch {
      // handled by the mutation's meta.errorMessage
    }
  };

  const saveNew = (d: HoldingFormData) =>
    run(
      () =>
        create.mutateAsync({
          name: d.name,
          type: props.type,
          memberId: d.memberId ?? undefined,
          growthRatePct: props.kind === "asset" ? d.growthRatePct : (d.growthRatePct ?? undefined),
          initialValue: d.initialValue,
          initialValueDate: d.initialValueDate,
          disposedAt: d.disposedAt ?? undefined,
          disposalAccountId: d.disposalAccountId ?? undefined,
          ...(props.kind === "account"
            ? {
                monthlyContributionLimit: d.monthlyContributionLimit ?? undefined,
                isISA: d.isISA || undefined,
                isaYearContribution: d.isaYearContribution ?? undefined,
              }
            : {}),
        }),
      () => setIsAddingItem(false)
    );

  const saveEdit = (item: AssetItem | AccountItem, d: HoldingFormData) =>
    run(
      async () => {
        await update.mutateAsync({
          id: item.id,
          data: {
            name: d.name,
            memberId: d.memberId,
            growthRatePct: d.growthRatePct ?? null,
            disposedAt: d.disposedAt ?? undefined,
            disposalAccountId: d.disposalAccountId ?? undefined,
            ...(props.kind === "account"
              ? {
                  ...(d.monthlyContributionLimit !== undefined
                    ? { monthlyContributionLimit: d.monthlyContributionLimit }
                    : {}),
                  isISA: d.isISA || undefined,
                  isaYearContribution: d.isaYearContribution ?? undefined,
                }
              : {}),
          },
        });
        // An edited value corrects the latest valuation (or records a first one).
        if (d.currentValue !== undefined) {
          await setCurrentValue.mutateAsync({
            ownerId: item.id,
            latestBalanceId: item.balances[0]?.id ?? null,
            value: d.currentValue,
          });
        }
      },
      () => setEditingId(null)
    );

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <RightPanelHeader
        title={label}
        meta={
          <>
            <span className="text-xs text-text-tertiary">
              {items.length} {items.length === 1 ? "item" : "items"}
            </span>
            <span className="font-numeric text-sm text-page-accent">
              {formatCurrency(typeTotal)}
            </span>
          </>
        }
        actions={
          <GhostAddButton
            onClick={() => {
              setIsAddingItem(true);
              setExpandedId(null);
              setEditingId(null);
            }}
            disabled={isAddingItem}
          />
        }
      />

      {/* Content */}
      <div className="px-6 flex-1 min-h-0 overflow-y-auto">
        {/* Add form at top */}
        <AnimatePresence initial={false}>
          {isAddingItem && (
            <motion.div
              key="add-form"
              variants={EXPAND}
              initial="initial"
              animate="animate"
              exit="exit"
              style={{ overflow: "hidden" }}
            >
              {props.kind === "asset" ? (
                <AssetForm
                  mode="add"
                  assetType={props.type}
                  isSaving={create.isPending}
                  onSave={saveNew}
                  onCancel={() => setIsAddingItem(false)}
                />
              ) : (
                <AccountForm
                  mode="add"
                  type={props.type}
                  isSaving={create.isPending}
                  onSave={saveNew}
                  onCancel={() => setIsAddingItem(false)}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Empty state */}
        {items.length === 0 && !isAddingItem && (
          <GhostedListEmpty
            ctaHeading={copy.emptyHeading(label)}
            ctaText={copy.emptyText}
            ctaButtonLabel="+ Add"
            onCtaClick={() => setIsAddingItem(true)}
          />
        )}

        {/* Item list */}
        {items.map((item) => (
          <div key={item.id} data-search-focus={item.id}>
            <AssetAccountRow
              item={item}
              itemKind={kind}
              stalenessThresholdMonths={staleness}
              hasIsaOverForecast={
                "isISA" in item &&
                item.isISA === true &&
                isaOverForecastMemberIds.has(item.memberId ?? "")
              }
              isExpanded={expandedId === item.id}
              isEditing={editingId === item.id}
              isRecording={recordingId === item.id}
              isSavingEdit={update.isPending || setCurrentValue.isPending}
              isSavingRecord={recordBalance.isPending}
              isSavingConfirm={confirm.isPending}
              onToggle={() => {
                // Moving to another row abandons any in-progress edit/record — otherwise
                // that row stays in edit mode and its header ignores clicks.
                if (editingId !== null && editingId !== item.id) setEditingId(null);
                if (recordingId !== null && recordingId !== item.id) setRecordingId(null);
                if (closingId !== null && closingId !== item.id) setClosingId(null);
                setExpandedId(expandedId === item.id ? null : item.id);
              }}
              isClosing={closingId === item.id}
              isSavingClose={kind === "asset" ? update.isPending : closeAccount.isPending}
              onStartClose={() => {
                setClosingId(item.id);
                setExpandedId(item.id);
                setRecordingId(null);
              }}
              onCancelClose={() => setClosingId(null)}
              onConfirmClose={({ date, transferToAccountId }) =>
                void run(
                  () =>
                    // Assets close once their value is £0; accounts can move any
                    // remaining balance to another account as they close.
                    kind === "asset"
                      ? update.mutateAsync({
                          id: item.id,
                          data: { disposedAt: date, disposalAccountId: null },
                        })
                      : closeAccount.mutateAsync({
                          id: item.id,
                          data: { date, transferToAccountId },
                        }),
                  () => setClosingId(null)
                )
              }
              onStartEdit={() => {
                setEditingId(item.id);
                setExpandedId(item.id);
                setRecordingId(null);
              }}
              onStartRecord={() => {
                setRecordingId(item.id);
                setExpandedId(item.id);
                setClosingId(null);
              }}
              onCancelEdit={() => setEditingId(null)}
              onCancelRecord={() => setRecordingId(null)}
              onDeleteRequest={() => setDeletingId(item.id)}
              onConfirm={() =>
                void run(
                  () => confirm.mutateAsync(item.id),
                  () => setEditingId(null)
                )
              }
              onSaveEdit={(d) => void saveEdit(item, d)}
              onZeroIsaContribution={
                kind === "account"
                  ? () => update.mutate({ id: item.id, data: { isaYearContribution: 0 } })
                  : undefined
              }
              onSaveRecord={({ value, date, note }) =>
                void run(
                  () => recordBalance.mutateAsync({ id: item.id, data: { value, date, note } }),
                  () => setRecordingId(null)
                )
              }
            />
            {props.kind === "account" &&
              props.type === "Savings" &&
              expandedId === item.id &&
              editingId !== item.id && (
                <div className="px-4 pt-2">
                  <SavingsContributionNudge account={item as AccountItem} showPence={showPence} />
                </div>
              )}
          </div>
        ))}

        {/* ISA allowance indicator — Savings accounts only */}
        {props.kind === "account" && props.type === "Savings" && <IsaAllowanceIndicator />}

        {/* Disposed section */}
        {disposedItems.length > 0 && (
          <div className="mt-2 border-t border-foreground/5 pt-2">
            <button
              type="button"
              onClick={() => setDisposedOpen((o) => !o)}
              className="flex items-center gap-1.5 px-0 py-1 text-2xs text-text-muted hover:text-text-tertiary transition-colors"
              aria-expanded={disposedOpen}
            >
              <span>{disposedOpen ? "▾" : "▸"}</span>
              <span>Disposed ({disposedItems.length})</span>
            </button>
            <AnimatePresence initial={false}>
              {disposedOpen && (
                <motion.div
                  key="disposed-list"
                  variants={EXPAND}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  style={{ overflow: "hidden" }}
                >
                  {disposedItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between py-2 border-b border-foreground/5 opacity-60"
                    >
                      <span className="flex flex-col gap-px">
                        <span className="text-xs text-text-secondary">{item.name}</span>
                        <span className="text-2xs text-text-muted">
                          Disposed {item.disposedAt ? formatShortDate(item.disposedAt) : ""}
                        </span>
                      </span>
                      <button
                        onClick={() => setDeletingId(item.id)}
                        className="text-2xs text-text-muted hover:text-destructive transition-colors"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={!!deletingId}
        onClose={() => setDeletingId(null)}
        onConfirm={() =>
          run(
            () => remove.mutateAsync(deletingId!),
            () => {
              setDeletingId(null);
              setEditingId(null);
              setExpandedId(null);
            }
          )
        }
        title={deletingItem ? `Remove ${deletingItem.name}?` : `Remove ${copy.noun}?`}
        message={
          deletingItem
            ? `${deletingItem.name} will be permanently removed.`
            : `This ${copy.noun} will be permanently removed.`
        }
        confirmText="Remove"
        variant="danger"
        isLoading={remove.isPending}
      />
    </div>
  );
}
