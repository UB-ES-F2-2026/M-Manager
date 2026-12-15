import Button from "../../../components/ui/Button";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import { useConfirmReceipt, type PendingPayment } from "../hooks/useConfirmReceipt";
import { confirmReceiptDescription, pendingPaymentText } from "../settleDebtTexts";
import AccountField from "../../../components/ui/AccountField";

type GroupPendingConfirmationsProps = {
  /** Result of `api.groups.listPendingConfirmations`; undefined while it loads. */
  payments: readonly PendingPayment[] | null | undefined;
};

/**
 * «Pagaments per confirmar» of the group detail (US4.5): the payments made to
 * the signed-in user, each with «Confirmar recepció». The dialog asks which
 * account the money arrived at; once confirmed, Convex removes the row on its
 * own. Hidden when there is nothing to confirm.
 */
export default function GroupPendingConfirmations({ payments }: GroupPendingConfirmationsProps) {
  const {
    accounts,
    selected,
    account,
    setAccount,
    isConfirming,
    error,
    requestConfirm,
    cancelConfirm,
    confirmReceipt,
  } = useConfirmReceipt();

  if (!payments || payments.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-slate-900">Pagaments per confirmar</h2>
      <ul className="flex flex-col gap-3">
        {payments.map((payment) => (
          <li
            key={payment._id}
            className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-white p-4"
          >
            <p className="text-sm break-words text-slate-900">{pendingPaymentText(payment)}</p>
            <Button onClick={() => requestConfirm(payment)}>Confirmar recepció</Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={selected !== null}
        title="Confirmar recepció"
        description={selected === null ? "" : confirmReceiptDescription(selected)}
        confirmLabel="Confirmar recepció"
        confirmVariant="primary"
        loading={isConfirming}
        error={error}
        onConfirm={confirmReceipt}
        onCancel={cancelConfirm}
      >
        <AccountField
          label="Rebut a"
          noAccount="last"
          accounts={accounts}
          value={account}
          onChange={setAccount}
          disabled={isConfirming}
        />
      </ConfirmDialog>
    </section>
  );
}
