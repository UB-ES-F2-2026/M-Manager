import type { Doc } from "../../../../convex/_generated/dataModel";
import { formatMoney } from "../../../lib/money";
import { debtPaidPercent, sumPaidCents } from "../debtProgress";
import DebtProgressBar from "./DebtProgressBar";

type DebtProgressCardProps = {
  debt: Doc<"debts">;
  /** The debt's payments (`debtPayments.listForDebt`). */
  payments: readonly { amountCents: number }[];
};

/**
 * Progress card at the top of «Editar deute» (US3.4): «Queden X € · Y %»
 * and the same bar as in «Actius i deutes». What has been paid is the sum of
 * the payments, so `netWorth.getDebt` does not need to return it.
 */
export default function DebtProgressCard({ debt, payments }: DebtProgressCardProps) {
  const paidCents = sumPaidCents(payments);
  const percent = debtPaidPercent({ amountCents: debt.amountCents, paidCents });

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-sm text-slate-900">
        Queden <span className="font-semibold text-danger">{formatMoney(debt.amountCents)}</span>
        {" · "}
        {percent} %
      </p>
      <DebtProgressBar
        concept={debt.concept}
        amountCents={debt.amountCents}
        paidCents={paidCents}
        hideLabel
      />
    </div>
  );
}
