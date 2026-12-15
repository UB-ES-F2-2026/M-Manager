import { Link } from "react-router-dom";
import { IncomeIcon, TransferIcon } from "../../../components/ui/icons";
import { formatSignedMoney } from "../../../lib/money";
import type { RecurringPayment } from "../groupRecurringByStatus";
import { recurringEditPath } from "../recurringEditPath";
import { recurringItemDetails } from "../recurringItemDetails";

type RecurringListItemProps = {
  payment: RecurringPayment;
  /** Label of its account (US3.5), e.g. «Efectiu (tancat)». Missing for «Sense compte». */
  accountLabel?: string;
};

/**
 * One row of «Moviments recurrents» (US2.6). Active and paused payments open
 * «Editar el recurrent»; a finished one cannot be edited, so it is not a link
 * and is shown faded.
 */
export default function RecurringListItem({ payment, accountLabel }: RecurringListItemProps) {
  const isIncome = payment.type === "income";
  const content = (
    <>
      <span
        aria-hidden="true"
        className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
          isIncome ? "bg-green-50 text-success" : "bg-danger-soft text-danger"
        }`}
      >
        {isIncome ? <IncomeIcon className="size-5" /> : <TransferIcon className="size-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-900">{payment.concept}</p>
        <p className="text-xs text-slate-500">{recurringItemDetails(payment, accountLabel)}</p>
      </div>
      <p className={`font-semibold ${isIncome ? "text-success" : "text-danger"}`}>
        {formatSignedMoney(payment.amountCents, payment.type)}
      </p>
    </>
  );

  if (payment.status === "finished") {
    return <li className="flex items-center gap-3 px-4 py-3 opacity-60">{content}</li>;
  }

  return (
    <li>
      <Link
        to={recurringEditPath(payment._id)}
        className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
      >
        {content}
      </Link>
    </li>
  );
}
