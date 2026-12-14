import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";

export const DELETE_ERROR_MESSAGES = {
  asset: "No s'ha pogut eliminar l'actiu. Torna-ho a provar.",
  debt: "No s'ha pogut eliminar el deute. Torna-ho a provar.",
} as const;

/** The asset or debt to delete. */
export type NetWorthDeleteTarget =
  | { kind: "asset"; id: Id<"assets"> }
  | { kind: "debt"; id: Id<"debts"> };

export type NetWorthRemovers = {
  removeAsset: (args: { assetId: Id<"assets"> }) => Promise<unknown>;
  removeDebt: (args: { debtId: Id<"debts"> }) => Promise<unknown>;
};

/**
 * Backend errors whose message is shown as it comes: the item no longer exists,
 * an account with movements (US3.5, close only), or a debt with payments (US3.4).
 */
const SHOWN_ERROR_CODES = ["NOT_FOUND", "ACCOUNT_HAS_MOVEMENTS", "DEBT_HAS_PAYMENTS"] as const;

function isShownDeleteError(
  error: unknown,
): error is ConvexError<{ code: string; message: string }> {
  return (
    error instanceof ConvexError &&
    typeof error.data === "object" &&
    error.data !== null &&
    (SHOWN_ERROR_CODES as readonly string[]).includes(error.data.code) &&
    typeof error.data.message === "string"
  );
}

/**
 * Deletes the asset or debt. Returns null on success or the message to show:
 * the backend's for a missing item, an account with movements, or a debt with
 * payments; a generic "try again" for anything else.
 */
export async function attemptDeleteNetWorthItem(
  removers: NetWorthRemovers,
  target: NetWorthDeleteTarget,
): Promise<string | null> {
  try {
    if (target.kind === "asset") {
      await removers.removeAsset({ assetId: target.id });
    } else {
      await removers.removeDebt({ debtId: target.id });
    }
    return null;
  } catch (error) {
    if (isShownDeleteError(error)) {
      return error.data.message;
    }
    return DELETE_ERROR_MESSAGES[target.kind];
  }
}

/** Confirmation state and delete action for one asset or debt (US3.2 AC3). */
export function useDeleteNetWorthItem(target: NetWorthDeleteTarget, onDeleted: () => void) {
  const removeAsset = useMutation(api.netWorth.removeAsset);
  const removeDebt = useMutation(api.netWorth.removeDebt);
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
    const message = await attemptDeleteNetWorthItem({ removeAsset, removeDebt }, target);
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