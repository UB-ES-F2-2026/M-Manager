import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { LIQUID_ASSET_TYPES } from "../../../../convex/lib/assetTypes";
import { formatMoney } from "../../../lib/money";

export const CLOSE_ERROR_MESSAGE = "No s'ha pogut tancar el compte. Torna-ho a provar.";

/** True for an open bank account or cash: the assets that can be closed (US3.5). */
export function isOpenAccount(asset: Pick<Doc<"assets">, "type" | "closedAt">): boolean {
  return LIQUID_ASSET_TYPES.includes(asset.type) && asset.closedAt === undefined;
}

/**
 * Why the account cannot be closed yet, or null when it can (US3.5 AC4):
 * only an account with balance 0 can be closed.
 */
export function closeBlockedReason(asset: Pick<Doc<"assets">, "amountCents">): string | null {
  return asset.amountCents === 0
    ? null
    : `Només es pot tancar un compte amb saldo 0. Ara hi tens ${formatMoney(asset.amountCents)}.`;
}

/** Message for an error from `api.netWorth.closeAccount`. */
export function getCloseAccountError(error: unknown): string {
  if (
    error instanceof ConvexError &&
    typeof error.data === "object" &&
    error.data !== null &&
    typeof error.data.code === "string" &&
    typeof error.data.message === "string" &&
    error.data.code !== "UNAUTHENTICATED"
  ) {
    // ACCOUNT_NOT_EMPTY, ACCOUNT_CLOSED, INVALID_ACCOUNT, NOT_FOUND: their text says why.
    return error.data.message;
  }
  return CLOSE_ERROR_MESSAGE;
}

/** Confirmation state and close action for one account (US3.5). */
export function useCloseAccount(assetId: Id<"assets">, onClosed: () => void) {
  const closeAccount = useMutation(api.netWorth.closeAccount);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function requestClose() {
    setError(null);
    setIsConfirming(true);
  }

  function cancelClose() {
    setIsConfirming(false);
  }

  async function confirmClose() {
    setIsClosing(true);
    setError(null);
    try {
      await closeAccount({ assetId });
      setIsConfirming(false);
      onClosed();
    } catch (closeError) {
      setError(getCloseAccountError(closeError));
    } finally {
      setIsClosing(false);
    }
  }

  return { isConfirming, isClosing, error, requestClose, cancelClose, confirmClose };
}
