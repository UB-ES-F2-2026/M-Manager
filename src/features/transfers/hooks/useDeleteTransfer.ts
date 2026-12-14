import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { insufficientBalanceMessage } from "./useTransferForm";

export const DELETE_TRANSFER_ERROR_MESSAGE =
  "No s'ha pogut eliminar la transferència. Torna-ho a provar.";

/**
 * Deletes the transfer (US3.6 · AC4). Returns null on success or the message to
 * show: deleting takes the amount back from the destination, so it fails with
 * «No hi ha prou saldo a {compte} (X €).» if that account has spent it.
 */
export async function attemptDeleteTransfer(
  removeTransfer: (args: { transferId: Id<"transfers"> }) => Promise<unknown>,
  transferId: Id<"transfers">,
): Promise<string | null> {
  try {
    await removeTransfer({ transferId });
    return null;
  } catch (error) {
    if (error instanceof ConvexError && typeof error.data === "object" && error.data !== null) {
      const data = error.data as Record<string, unknown>;
      if (
        data.code === "INSUFFICIENT_BALANCE" &&
        typeof data.accountName === "string" &&
        typeof data.balanceCents === "number"
      ) {
        return insufficientBalanceMessage(data.accountName, data.balanceCents);
      }
      if (data.code === "NOT_FOUND" && typeof data.message === "string") {
        return data.message;
      }
    }
    return DELETE_TRANSFER_ERROR_MESSAGE;
  }
}

/** Confirmation state and delete action for one transfer (US3.6 · AC4). */
export function useDeleteTransfer(transferId: Id<"transfers">, onDeleted: () => void) {
  const removeTransfer = useMutation(api.transfers.remove);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function requestDelete() {
    setError(null);
    setIsConfirming(true);
  }

  function cancelDelete() {
    setIsConfirming(false);
  }

  async function confirmDelete() {
    setIsDeleting(true);
    setError(null);
    const message = await attemptDeleteTransfer(removeTransfer, transferId);
    setIsDeleting(false);
    if (message === null) {
      setIsConfirming(false);
      onDeleted();
      return;
    }
    setError(message);
  }

  return { isConfirming, isDeleting, error, requestDelete, cancelDelete, confirmDelete };
}
