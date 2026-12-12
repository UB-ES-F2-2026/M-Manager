import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../../convex/_generated/api";
import { TransferIcon } from "../../../components/ui/icons";
import { formatRelativeDay } from "../../../lib/dates";
import { formatMoney } from "../../../lib/money";

/** What `api.debtPayments.listForDebt` returns for an existing debt. */
export type DebtPayment = NonNullable<FunctionReturnType<typeof api.debtPayments.listForDebt>>[number];

/** Shown instead of the account's name when that account was deleted. */
export const DELETED_ACCOUNT_LABEL = "Compte eliminat";

type DebtPaymentHistoryProps = {
  /** Newest first, as `listForDebt` returns them. */
  payments: DebtPayment[];
  nowMs: number;
};

/**
 * «Pagaments» on the debt's edit screen (US3.4): «{compte} · {data}» and the
 * amount of each payment, newest first. Nothing is shown before the first one.
 */
export default function DebtPaymentHistory({ payments, nowMs }: DebtPaymentHistoryProps) {
  if (payments.length === 0) {
    return null;
  }

  return (
    <section aria-label="Pagaments" className="flex flex-col gap-2">
      <h2 className="text-base font-semibold text-slate-900">Pagaments</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {payments.map((payment) => (
          <li key={payment._id} className="flex items-center gap-3 px-4 py-3">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger"
            >
              <TransferIcon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">Pagament</p>
              <p className="truncate text-xs text-slate-500">
                {payment.accountName ?? DELETED_ACCOUNT_LABEL} ·{" "}
                {formatRelativeDay(payment.date, nowMs)}
              </p>
            </div>
            <p className="font-semibold text-danger">−{formatMoney(payment.amountCents)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
