import { useQuery } from "convex/react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { PlusIcon } from "../../../components/ui/icons";
import { debtPaymentPath } from "../debtPaymentPath";
import DebtPaymentHistory from "./DebtPaymentHistory";
import DebtProgressCard from "./DebtProgressCard";

/**
 * Top of the debt's edit screen (US3.4): while something is pending, the
 * progress card and «Registrar un pagament»; then the history of its payments.
 */
export default function DebtPaymentsSection({ debt }: { debt: Doc<"debts"> }) {
  const payments = useQuery(api.debtPayments.listForDebt, { debtId: debt._id });
  const [now] = useState(() => Date.now());

  return (
    <>
      {debt.paidOffAt === undefined && payments && (
        <DebtProgressCard debt={debt} payments={payments} />
      )}
      {debt.paidOffAt === undefined && (
        <Link
          to={debtPaymentPath(debt._id)}
          className="flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white"
        >
          <PlusIcon className="size-5" />
          Registrar un pagament
        </Link>
      )}
      {payments && <DebtPaymentHistory payments={payments} nowMs={now} />}
    </>
  );
}
