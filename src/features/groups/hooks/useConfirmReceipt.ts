import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  defaultAccountChoice,
  NO_ACCOUNT,
  selectAccountOptions,
  type AccountChoice,
} from "../../../lib/accountOptions";

export const CONFIRM_RECEIPT_ERROR_MESSAGE =
  "No s'ha pogut confirmar el pagament. Torna-ho a provar.";

/** Backend errors whose message is already meant for the user. */
const USER_FACING_CODES = ["NOT_FOUND", "SETTLEMENT_NOT_PENDING", "INVALID_ACCOUNT"];

/** One of «Pagaments per confirmar», as `groups.listPendingConfirmations` returns it. */
export type PendingPayment = {
  _id: Id<"groupSettlements">;
  fromName: string;
  amountCents: number;
};

export type ConfirmSettlementMutation = (args: {
  settlementId: Id<"groupSettlements">;
  accountId?: Id<"assets">;
}) => Promise<unknown>;

function isUserFacingError(
  error: unknown,
): error is ConvexError<{ code: string; message: string }> {
  return (
    error instanceof ConvexError &&
    typeof error.data === "object" &&
    error.data !== null &&
    USER_FACING_CODES.includes(error.data.code) &&
    typeof error.data.message === "string"
  );
}

/**
 * Confirms the payment into `account`, or with «Sense compte» without
 * `accountId`. Returns null on success or the message to show.
 */
export async function attemptConfirmReceipt(
  confirmSettlement: ConfirmSettlementMutation,
  settlementId: Id<"groupSettlements">,
  account: AccountChoice,
): Promise<string | null> {
  try {
    await confirmSettlement(
      account === NO_ACCOUNT ? { settlementId } : { settlementId, accountId: account },
    );
    return null;
  } catch (error) {
    if (isUserFacingError(error)) {
      return error.data.message;
    }
    return CONFIRM_RECEIPT_ERROR_MESSAGE;
  }
}

/**
 * «Confirmar recepció» of «Pagaments per confirmar» (US4.5): which payment is
 * being confirmed, the account chosen for it and the dialog state.
 * The account starts at the user's first account, or «Sense compte».
 */
export function useConfirmReceipt() {
  const confirmSettlement = useMutation(api.groups.confirmSettlement);
  const netWorth = useQuery(api.netWorth.list);
  const accounts = netWorth === undefined ? [] : selectAccountOptions(netWorth.assets);
  const [selected, setSelected] = useState<PendingPayment | null>(null);
  const [account, setAccount] = useState<AccountChoice>(NO_ACCOUNT);
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function requestConfirm(payment: PendingPayment) {
    setError(null);
    setAccount(defaultAccountChoice(accounts));
    setSelected(payment);
  }

  function cancelConfirm() {
    setSelected(null);
  }

  async function confirmReceipt() {
    if (selected === null) {
      return;
    }
    setIsConfirming(true);
    setError(null);
    const message = await attemptConfirmReceipt(confirmSettlement, selected._id, account);
    setIsConfirming(false);
    if (message === null) {
      setSelected(null);
      return;
    }
    setError(message);
  }

  return {
    accounts,
    selected,
    account,
    setAccount,
    isConfirming,
    error,
    requestConfirm,
    cancelConfirm,
    confirmReceipt,
  };
}
