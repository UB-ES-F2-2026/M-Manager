import type { Doc } from "../../../../convex/_generated/dataModel";
import { formatMoney } from "../../../lib/money";
import { debtBarPercent, debtTotalCents, formatPaidOffDate } from "../debtProgress";
import DebtProgressBar from "./DebtProgressBar";

/** A debt with the sum of its payments (`sumPaidCents`). */
export type DebtWithPaid = Doc<"debts"> & { paidCents: number };

/**
 * Progress card at the top of «Editar deute» (US3.4). While something is
 * pending: «Queden X € · Y %», the bar and «Pagat X € de Y €». A paid-off debt
 * shows «Liquidat el {data}», the bar at 100 % and that it no longer counts in
 * the net worth.
 */
export default function DebtProgressCard({ debt }: { debt: DebtWithPaid }) {
  const percent = debtBarPercent(debt);
  const isPaidOff = debt.paidOffAt !== undefined;

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
      {debt.paidOffAt === undefined ? (
        <p className="text-sm text-slate-900">
          Queden <span className="font-semibold text-danger">{formatMoney(debt.amountCents)}</span>
          {" · "}
          {percent} %
        </p>
      ) : (
        <p className="text-sm font-semibold text-success">
          Liquidat el {formatPaidOffDate(debt.paidOffAt)}
        </p>
      )}
      <DebtProgressBar
        concept={debt.concept}
        amountCents={debt.amountCents}
        paidCents={debt.paidCents}
        paidOffAt={debt.paidOffAt}
        hideLabel
      />
      {debt.paidCents > 0 && (
        <p className="text-xs text-slate-500">
          Pagat {formatMoney(debt.paidCents)} de {formatMoney(debtTotalCents(debt))}
        </p>
      )}
      {isPaidOff && (
        <p className="text-xs text-slate-500">Aquest deute ja no compta al patrimoni net.</p>
      )}
    </div>
  );
}
