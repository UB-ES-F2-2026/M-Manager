import type { Id } from "../../../../convex/_generated/dataModel";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import { useDeleteTransfer } from "../hooks/useDeleteTransfer";

type DeleteTransferButtonProps = {
  transferId: Id<"transfers">;
  onDeleted: () => void;
};

/** «Eliminar transferència», with confirmation; the balances go back (US3.6 · AC4). */
export default function DeleteTransferButton({ transferId, onDeleted }: DeleteTransferButtonProps) {
  const { isConfirming, isDeleting, error, requestDelete, cancelDelete, confirmDelete } =
    useDeleteTransfer(transferId, onDeleted);

  return (
    <>
      <button
        type="button"
        onClick={requestDelete}
        className="w-full rounded-lg border border-danger px-4 py-3 text-sm font-semibold text-danger"
      >
        Eliminar transferència
      </button>
      <ConfirmDialog
        open={isConfirming}
        title="Vols eliminar aquesta transferència?"
        description="Els dos comptes tornaran al saldo que tenien abans. Aquesta acció no es pot desfer."
        confirmLabel={isDeleting ? "Eliminant…" : "Eliminar"}
        loading={isDeleting}
        error={error}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </>
  );
}
