import { ConvexError, v } from "convex/values";

/**
 * States of a recurring payment (US2.6).
 * - active: the daily job generates its movements.
 * - paused: generates nothing until it is resumed; the paused days are not backfilled.
 * - finished: generates nothing ever again; cannot be undone.
 */
export const RECURRENCE_STATUS = ["active", "paused", "finished"] as const;

export type RecurrenceStatus = (typeof RECURRENCE_STATUS)[number];

/** What the user can do with a recurring payment from its screens (US2.6). */
export const RECURRENCE_ACTIONS = ["edit", "pause", "finish", "resume"] as const;

export type RecurrenceAction = (typeof RECURRENCE_ACTIONS)[number];

/** Error shown when an action is not allowed in the current state (US2.6). */
export const ACTION_MSG = "Aquesta acció no és vàlida.";

/** Convex validator for `recurringTransactions.status`. */
export const recurringStatusValidator = v.union(
  v.literal("active"),
  v.literal("paused"),
  v.literal("finished"),
);

/**
 * Current state of a rule. Rules saved before US2.6 have no `status`
 * and count as active, so no data migration is needed.
 */
export function ruleStatus(rule: { status?: RecurrenceStatus }): RecurrenceStatus {
  if (!rule.status) {
    return "active";
  }
  return rule.status;
}

/**
 * Throws INVALID_ACTION when `action` is not allowed from `status` (US2.6):
 * edit and finish from active or paused, pause only from active,
 * resume only from paused. A finished rule accepts nothing.
 * Pass the resolved state (`ruleStatus(rule)`), not `rule.status`.
 */
export function assertRecurringAction(status: RecurrenceStatus, action: RecurrenceAction): void {
  const allowed =
    (action === "edit" && (status === "active" || status === "paused")) ||
    (action === "pause" && status === "active") ||
    (action === "resume" && status === "paused") ||
    (action === "finish" && (status === "active" || status === "paused"));

  if (!allowed) {
    throw new ConvexError({
      code: "INVALID_ACTION",
      message: ACTION_MSG,
    });
  }
}
