import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import type { RecurrenceStatus } from "../../../convex/lib/recurringStatus";
import { STATUS_GROUP_TITLES } from "./recurringStatusTexts";

/** One row of «Moviments recurrents»: what `api.recurring.list` returns per payment. */
export type RecurringPayment = FunctionReturnType<typeof api.recurring.list>[number];

export type RecurringGroup = {
  status: RecurrenceStatus;
  title: string;
  payments: RecurringPayment[];
};

const GROUP_ORDER: readonly RecurrenceStatus[] = ["active", "paused", "finished"];

/**
 * Groups the payments into «Actius», «Pausats» and «Finalitzats», in that
 * order (US2.6). Empty groups are left out. Inside each group the payments
 * keep the order of `recurring.list` (by concept).
 */
export function groupRecurringByStatus(payments: RecurringPayment[]): RecurringGroup[] {
  return GROUP_ORDER.map((status) => ({
    status,
    title: STATUS_GROUP_TITLES[status],
    payments: payments.filter((payment) => payment.status === status),
  })).filter((group) => group.payments.length > 0);
}
