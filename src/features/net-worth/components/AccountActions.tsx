import { Link } from "react-router-dom";
import type { Doc } from "../../../../convex/_generated/dataModel";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import { accountHistoryPath } from "../../transactions/accountHistoryPath";
import { closeBlockedReason, useCloseAccount } from "../hooks/useCloseAccount";

type AccountActionsProps = {
  /** An open bank account or cash. */
  account: Doc<"assets">;
  onClosed: () => void;
};

/**
 * Account options on «Editar actiu» (US3.5): «Veure'n els moviments», which
 * opens the history filtered by the account, and «Tancar el compte», only
 * possible with balance 0. Otherwise the reason is shown under the button.
 */
export default function AccountActions({ account, onClosed }: AccountActionsProps) {
  const { isConfirming, isClosing, error, requestClose, cancelClose, confirmClose } =
    useCloseAccount(account._id, onClosed);
  const blockedReason = closeBlockedReason(account);

  return (
    <div className="flex flex-col gap-3">
      <Link
        to={accountHistoryPath(account._id)}
        className="w-full rounded-lg border border-slate-300 px-4 py-3 text-center text-sm font-semibold text-slate-700"
      >
        Veure'n els moviments
      </Link>
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={requestClose}
          disabled={blockedReason !== null}
          aria-describedby={blockedReason ? `${account._id}-close-reason` : undefined}
          className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Tancar el compte
        </button>
        {blockedReason && (
          <p id={`${account._id}-close-reason`} className="text-xs text-slate-500">
            {blockedReason}
          </p>
        )}
      </div>
      <ConfirmDialog
        open={isConfirming}
        title="Vols tancar aquest compte?"
        description="Ja no sortirà per triar als formularis ni a «Actius i deutes». Els seus moviments el continuaran mostrant."
        confirmLabel={isClosing ? "Tancant…" : "Tancar el compte"}
        confirmVariant="primary"
        loading={isClosing}
        error={error}
        onConfirm={confirmClose}
        onCancel={cancelClose}
      />
    </div>
  );
}
