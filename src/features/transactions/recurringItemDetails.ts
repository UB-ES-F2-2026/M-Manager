import { CATEGORY_LABELS } from "./categoryLabels";
import type { RecurringPayment } from "./groupRecurringByStatus";
import { recurrenceSummary, STATUS_LABELS } from "./recurringStatusTexts";

/**
 * Second line of a row of «Moviments recurrents» (US2.6): category, account
 * (US3.5) and when it is charged, plus the state when it is not active.
 * «Sense compte» shows no account, like in the history. A finished payment no
 * longer charges, so it shows «Finalitzat» instead of when.
 */
export function recurringItemDetails(payment: RecurringPayment, accountLabel?: string): string {
  const details = [CATEGORY_LABELS[payment.category]];
  if (accountLabel !== undefined) {
    details.push(accountLabel);
  }
  if (payment.status !== "finished") {
    details.push(recurrenceSummary(payment));
  }
  if (payment.status !== "active") {
    details.push(STATUS_LABELS[payment.status]);
  }
  return details.join(" · ");
}
