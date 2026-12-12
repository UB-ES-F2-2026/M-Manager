import { CATEGORY_LABELS } from "./categoryLabels";
import type { RecurringPayment } from "./groupRecurringByStatus";
import { recurrenceSummary, STATUS_LABELS } from "./recurringStatusTexts";

/**
 * Second line of a row of «Moviments recurrents» (US2.6): category and when it
 * is charged, plus the state when it is not active. A finished payment no
 * longer charges, so it only shows «Finalitzat».
 */
export function recurringItemDetails(payment: RecurringPayment): string {
  const category = CATEGORY_LABELS[payment.category];
  if (payment.status === "finished") {
    return `${category} · ${STATUS_LABELS.finished}`;
  }
  const details = `${category} · ${recurrenceSummary(payment)}`;
  return payment.status === "paused" ? `${details} · ${STATUS_LABELS.paused}` : details;
}
