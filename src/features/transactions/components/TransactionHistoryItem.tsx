import { Link } from "react-router-dom";
import { IncomeIcon, TransferIcon } from "../../../components/ui/icons";
import { formatSignedMoney } from "../../../lib/money";
import { CATEGORY_LABELS } from "../categoryLabels";
import { isRecurringTransaction, type Transaction } from "../hooks/useTransactionHistory";
import { transactionEditPath } from "../transactionEditPath";

type TransactionHistoryItemProps = {
  transaction: Transaction;
  /** Label of the movement's account (US3.5), e.g. «Efectiu (tancat)». Missing for «Sense compte». */
  accountLabel?: string;
};

/**
 * One row of the history: concept, category, account (US3.5) and signed amount
 * (income green, expenses red). Recurring movements add «Recurrent» (US2.6).
 * The row opens the edit screen, where the transaction can also be deleted (US2.2).
 */
export default function TransactionHistoryItem({
  transaction,
  accountLabel,
}: TransactionHistoryItemProps) {
  const isIncome = transaction.type === "income";

  return (
    <li>
      <Link
        to={transactionEditPath(transaction._id)}
        className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
      >
        <span
          aria-hidden="true"
          className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
            isIncome ? "bg-green-50 text-success" : "bg-danger-soft text-danger"
          }`}
        >
          {isIncome ? <IncomeIcon className="size-5" /> : <TransferIcon className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-slate-900">{transaction.concept}</p>
          <p className="truncate text-xs text-slate-500">
            {CATEGORY_LABELS[transaction.category]}
            {accountLabel && ` · ${accountLabel}`}
            {isRecurringTransaction(transaction) && (
              <>
                {" · "}
                <span className="text-primary">Recurrent</span>
              </>
            )}
          </p>
        </div>
        <p className={`font-semibold ${isIncome ? "text-success" : "text-danger"}`}>
          {formatSignedMoney(transaction.amountCents, transaction.type)}
        </p>
      </Link>
    </li>
  );
}