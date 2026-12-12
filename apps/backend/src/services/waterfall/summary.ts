import { prisma } from "../../config/database.js";
import {
  INCOME_TYPE_LABELS,
  committedTotal,
  computeSurplus,
  splitMonthly,
  sumMonthly,
} from "@finplan/shared";
import type { IncomeType } from "@finplan/shared";
import { computeLifecycleState } from "../period.service.js";
import { buildSubcategoryTotals } from "./shared.js";

// ─── Summary ─────────────────────────────────────────────────────────────────

/**
 * The waterfall summary, with the server's `Date` values: JSON turns them into
 * the ISO strings of the shared `WaterfallSummary` wire type.
 */
export async function getWaterfallSummary(householdId: string) {
  const now = new Date();

  const [incomeSources, committedItems, discretionaryItems, allSubcategories] = await Promise.all([
    prisma.incomeSource.findMany({
      where: { householdId },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.committedItem.findMany({ where: { householdId }, orderBy: { sortOrder: "asc" } }),
    prisma.discretionaryItem.findMany({
      where: { householdId },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.subcategory.findMany({
      where: { householdId },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  const allItemIds = [
    ...incomeSources.map((s) => ({ type: "income_source" as const, id: s.id })),
    ...committedItems.map((s) => ({ type: "committed_item" as const, id: s.id })),
    ...discretionaryItems.map((s) => ({ type: "discretionary_item" as const, id: s.id })),
  ];

  const allPeriods =
    allItemIds.length > 0
      ? await prisma.itemAmountPeriod.findMany({
          where: {
            householdId,
            OR: allItemIds.map((item) => ({ itemType: item.type, itemId: item.id })),
          },
          orderBy: { startDate: "asc" },
        })
      : [];

  const periodsByItem = new Map<string, typeof allPeriods>();
  for (const period of allPeriods) {
    const key = `${period.itemType}:${period.itemId}`;
    const existing = periodsByItem.get(key) ?? [];
    existing.push(period);
    periodsByItem.set(key, existing);
  }

  function getCurrentAmountFromPeriods(periods: typeof allPeriods, now: Date): number {
    for (let i = periods.length - 1; i >= 0; i--) {
      const p = periods[i]!;
      if (p.startDate <= now && (p.endDate === null || p.endDate > now)) {
        return p.amount;
      }
    }
    return 0;
  }

  // Enrich items with period-derived amounts and filter by lifecycle
  const enrichedIncome = incomeSources.map((s) => {
    const periods = periodsByItem.get(`income_source:${s.id}`) ?? [];
    const amount = getCurrentAmountFromPeriods(periods, now);
    const lifecycleState = computeLifecycleState(periods, now);
    return { ...s, amount, lifecycleState };
  });
  const activeIncome = enrichedIncome.filter((s) => s.lifecycleState === "active");

  const enrichedCommitted = committedItems.map((s) => {
    const periods = periodsByItem.get(`committed_item:${s.id}`) ?? [];
    const amount = getCurrentAmountFromPeriods(periods, now);
    const lifecycleState = computeLifecycleState(periods, now);
    return { ...s, amount, lifecycleState };
  });
  const activeCommitted = enrichedCommitted.filter((s) => s.lifecycleState === "active");

  const enrichedDiscretionary = discretionaryItems.map((s) => {
    const periods = periodsByItem.get(`discretionary_item:${s.id}`) ?? [];
    const amount = getCurrentAmountFromPeriods(periods, now);
    const lifecycleState = computeLifecycleState(periods, now);
    return { ...s, amount, lifecycleState };
  });
  const activeDiscretionary = enrichedDiscretionary.filter((s) => s.lifecycleState === "active");

  const monthlyLikeIncome = activeIncome.filter(
    (s) => s.frequency === "monthly" || s.frequency === "weekly"
  );
  const nonMonthlyIncome = activeIncome.filter(
    (s) => s.frequency === "yearly" || s.frequency === "quarterly"
  );
  const oneOffIncome = activeIncome.filter((s) => s.frequency === "one_off");

  const incomeTotal = sumMonthly([...monthlyLikeIncome, ...nonMonthlyIncome], (i) => i.frequency);

  // Group active non-oneOff sources by incomeType for left panel navigation
  const activeNonOneOff = [...monthlyLikeIncome, ...nonMonthlyIncome];
  const typeMap = new Map<IncomeType, typeof activeNonOneOff>();
  for (const src of activeNonOneOff) {
    const group = typeMap.get(src.incomeType) ?? [];
    group.push(src);
    typeMap.set(src.incomeType, group);
  }

  // The types are parts of the income total, so their totals add up to it.
  const typeGroups = Array.from(typeMap.entries());
  const typeTotals = splitMonthly(
    typeGroups.map(([, sources]) => sources),
    (src) => src.frequency
  ).parts;
  const byType = typeGroups.map(([type, sources], i) => ({
    type,
    label: INCOME_TYPE_LABELS[type],
    monthlyTotal: typeTotals[i]!,
    sources,
  }));

  // one_off committed items are excluded from the recurring total — they appear in cashflow only
  // Committed: monthly-like items at monthly equivalent, non-monthly items averaged
  const monthlyLikeCommitted = activeCommitted.filter(
    (i) => i.spendType === "monthly" || i.spendType === "weekly"
  );
  const nonMonthlyCommitted = activeCommitted.filter(
    (i) => i.spendType === "yearly" || i.spendType === "quarterly"
  );
  const committedMonthlyTotal = sumMonthly(monthlyLikeCommitted, (b) => b.spendType);
  const nonMonthlyMonthlyAvg = sumMonthly(nonMonthlyCommitted, (b) => b.spendType);

  // Detect savings subcategory to split discretionary items
  const savingsSubcategory =
    allSubcategories.find((s) => s.tier === "discretionary" && s.name === "Savings") ?? null;

  const savingsItems = savingsSubcategory
    ? activeDiscretionary.filter((i) => i.subcategoryId === savingsSubcategory.id)
    : [];
  const categoryItems = savingsSubcategory
    ? activeDiscretionary.filter((i) => i.subcategoryId !== savingsSubcategory.id)
    : activeDiscretionary;

  // Discretionary: all items summed for waterfall total. Each item's monthly
  // amount is its share of that total, so the items add up to it exactly.
  const discretionarySplit = splitMonthly(
    activeDiscretionary.map((item) => [item]),
    (c) => c.spendType
  );
  const discretionaryTotal = discretionarySplit.total;
  const monthlyShare = new Map(
    activeDiscretionary.map((item, i) => [item.id, discretionarySplit.parts[i]!])
  );
  const savingsTotal = sumMonthly(savingsItems, (a) => a.spendType);

  const surplus = computeSurplus({
    income: incomeTotal,
    committed: committedTotal({
      monthlyTotal: committedMonthlyTotal,
      monthlyAvg12: nonMonthlyMonthlyAvg,
    }),
    discretionary: discretionaryTotal,
  });

  // Build subcategory totals per tier
  const incomeSubs = allSubcategories.filter((s) => s.tier === "income");
  const committedSubs = allSubcategories.filter((s) => s.tier === "committed");
  const discretionarySubs = allSubcategories.filter((s) => s.tier === "discretionary");

  const incomeOtherId = incomeSubs.find((s) => s.name === "Other")?.id ?? null;
  const committedOtherId = committedSubs.find((s) => s.name === "Other")?.id ?? null;
  const discretionaryOtherId = discretionarySubs.find((s) => s.name === "Other")?.id ?? null;

  // The subcategory rows are parts of their tier total, so they count the same
  // items: active ones only (no future or expired items), and no one-off income.
  const incomeForSubcategories = activeIncome.filter((s) => s.frequency !== "one_off");

  const incomeBySubcategory = buildSubcategoryTotals(
    incomeSubs,
    incomeForSubcategories,
    incomeOtherId
  );
  const committedBySubcategory = buildSubcategoryTotals(
    committedSubs,
    activeCommitted,
    committedOtherId
  );
  const discretionaryBySubcategory = buildSubcategoryTotals(
    discretionarySubs,
    activeDiscretionary,
    discretionaryOtherId
  );

  return {
    income: {
      total: incomeTotal,
      byType,
      bySubcategory: incomeBySubcategory,
      monthly: monthlyLikeIncome,
      nonMonthly: nonMonthlyIncome,
      oneOff: oneOffIncome,
    },
    committed: {
      monthlyTotal: committedMonthlyTotal,
      monthlyAvg12: nonMonthlyMonthlyAvg,
      bySubcategory: committedBySubcategory,
      bills: monthlyLikeCommitted,
      nonMonthlyBills: nonMonthlyCommitted,
    },
    discretionary: {
      total: discretionaryTotal,
      bySubcategory: discretionaryBySubcategory,
      categories: categoryItems.map((c) => ({
        ...c,
        monthlyBudget: monthlyShare.get(c.id)!,
      })),
      savings: {
        total: savingsTotal,
        allocations: savingsItems.map((a) => ({
          ...a,
          monthlyAmount: monthlyShare.get(a.id)!,
        })),
      },
    },
    surplus,
  };
}
