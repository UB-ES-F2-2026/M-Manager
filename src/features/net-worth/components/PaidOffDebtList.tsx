import { Link } from "react-router-dom";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { initialsFromLabel } from "../../../lib/initialsFromLabel";
import { formatMoney } from "../../../lib/money";
import { netWorthEditPath } from "../netWorthEditPath";

/** A debt as `netWorth.listPaidOff` returns it. */
export type PaidOffDebt = Doc<"debts"> & { paidOffAt: number; paidCents: number };

const PAID_OFF_DATE = new Intl.DateTimeFormat("ca-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/**
 * «Deutes liquidats» on the home screen (US3.4 AC4): paid-off debts no longer
 * count in «Actius i deutes» nor in net worth, but can still be looked up.
 * Each row opens the debt, where its payments can be seen (and where setting a
 * pending amount above 0 reopens it).
 */
export default function PaidOffDebtList({ debts }: { debts: PaidOffDebt[] }) {
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      {debts.map((debt) => (
        <li key={debt._id}>
          <Link
            to={netWorthEditPath("debt", debt._id)}
            className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
          >
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-sm font-semibold text-success"
            >
              {initialsFromLabel(debt.concept)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-slate-900">{debt.concept}</p>
              <p className="text-xs text-slate-500">
                Liquidat el {PAID_OFF_DATE.format(debt.paidOffAt)}
              </p>
            </div>
            {debt.paidCents > 0 && (
              <p className="text-right text-xs text-slate-500">
                Pagat{" "}
                <span className="block text-sm font-semibold text-slate-900">
                  {formatMoney(debt.paidCents)}
                </span>
              </p>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
