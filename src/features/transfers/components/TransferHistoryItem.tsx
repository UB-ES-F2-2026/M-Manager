import { Link } from "react-router-dom";
import { TransferIcon } from "../../../components/ui/icons";
import { formatMoney } from "../../../lib/money";
import type { HistoryTransfer } from "../../transactions/historyEntries";
import { transferEditPath } from "../transferEditPath";

/** Shown instead of an account's name when that account was deleted. */
export const DELETED_ACCOUNT_LABEL = "Compte eliminat";

/**
 * A transfer in the history (US3.6 · AC3): the transfer icon, «{origen} →
 * {destí}», its concept and the amount in a neutral colour and without sign,
 * because it is neither an expense nor an income. It opens the edit screen.
 */
export default function TransferHistoryItem({ transfer }: { transfer: HistoryTransfer }) {
  const from = transfer.fromAccountName ?? DELETED_ACCOUNT_LABEL;
  const to = transfer.toAccountName ?? DELETED_ACCOUNT_LABEL;

  return (
    <li>
      <Link
        to={transferEditPath(transfer._id)}
        className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
      >
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600"
        >
          <TransferIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-slate-900">
            {from} → {to}
          </p>
          <p className="truncate text-xs text-slate-500">{transfer.concept}</p>
        </div>
        <p className="font-semibold text-slate-900">{formatMoney(transfer.amountCents)}</p>
      </Link>
    </li>
  );
}
