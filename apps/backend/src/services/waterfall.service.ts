// Composition root for the waterfall service. The concrete implementations live
// in cohesive sibling modules under ./waterfall/; this file assembles them into
// the single `waterfallService` object and re-exports the public types so the
// import path and public surface stay identical for routes and tests.

import * as summary from "./waterfall/summary.js";
import * as income from "./waterfall/income.crud.js";
import * as committed from "./waterfall/committed.crud.js";
import * as discretionary from "./waterfall/discretionary.crud.js";
import * as history from "./waterfall/history.js";
import * as periods from "./waterfall/periods.js";


export const waterfallService = {
  // ─── Summary ────────────────────────────────────────────────────────────────
  getWaterfallSummary: summary.getWaterfallSummary,

  // ─── Income sources ───────────────────────────────────────────────────────────
  listIncome: income.listIncome,
  getIncome: income.getIncome,
  createIncome: income.createIncome,
  updateIncome: income.updateIncome,
  deleteIncome: income.deleteIncome,
  confirmIncome: income.confirmIncome,

  // ─── Committed items ──────────────────────────────────────────────────────────
  listCommitted: committed.listCommitted,
  getCommitted: committed.getCommitted,
  createCommitted: committed.createCommitted,
  updateCommitted: committed.updateCommitted,
  deleteCommitted: committed.deleteCommitted,
  confirmCommitted: committed.confirmCommitted,

  // ─── Discretionary items ─────────────────────────────────────────────────────
  listDiscretionary: discretionary.listDiscretionary,
  getDiscretionary: discretionary.getDiscretionary,
  listDiscretionaryStale: discretionary.listDiscretionaryStale,
  createDiscretionary: discretionary.createDiscretionary,
  updateDiscretionary: discretionary.updateDiscretionary,
  deleteDiscretionary: discretionary.deleteDiscretionary,
  confirmDiscretionary: discretionary.confirmDiscretionary,

  // ─── Delete all ───────────────────────────────────────────────────────────────
  deleteAll: history.deleteAll,

  // ─── Item amount periods (ownership-checked) ─────────────────────────────────
  listItemPeriods: periods.listItemPeriods,
  createItemPeriod: periods.createItemPeriod,
  updateItemPeriod: periods.updateItemPeriod,
  deleteItemPeriod: periods.deleteItemPeriod,
};
