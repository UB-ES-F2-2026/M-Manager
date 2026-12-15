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
import { insufficientBalanceMessage } from "../settleDebtTexts";

export const SETTLE_DEBT_ERROR_MESSAGE = "No s'ha pogut saldar el deute. Torna-ho a provar.";

/** Backend errors whose message is already meant for the user. */
const USER_FACING_CODES = [
  "NOT_FOUND",
  "TRANSFER_NOT_PENDING",
  "INVALID_ACCOUNT",
  "GROUP_CLOSED",
];

/** One of the «Per saldar» transfers returned by `groups.getBalances`. */
export type SettleTransfer = {
  fromUserId: Id<"users">;
  toUserId: Id<"users">;
  amountCents: number;
  fromName: string;
  toName: string;
};

export type SettleDebtMutation = (args: {
  groupId: string;
  fromUserId: Id<"users">;
  toUserId: Id<"users">;
  amountCents: number;
  fromAccountId?: Id<"assets">;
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

/** The chosen account has less than the debt: the backend says how much it has. */
function isInsufficientBalanceError(
  error: unknown,
): error is ConvexError<{ code: string; accountName: string; balanceCents: number }> {
  return (
    error instanceof ConvexError &&
    typeof error.data === "object" &&
    error.data !== null &&
    error.data.code === "INSUFFICIENT_BALANCE" &&
    typeof error.data.accountName === "string" &&
    typeof error.data.balanceCents === "number"
  );
}

/**
 * Records the payment from `account`, or with «Sense compte» without
 * `fromAccountId`. Returns null on success or the message to show.
 */
export async function attemptSettleDebt(
  settleDebt: SettleDebtMutation,
  groupId: string,
  transfer: SettleTransfer,
  account: AccountChoice = NO_ACCOUNT,
): Promise<string | null> {
  try {
    await settleDebt({
      groupId,
      fromUserId: transfer.fromUserId,
      toUserId: transfer.toUserId,
      amountCents: transfer.amountCents,
      ...(account === NO_ACCOUNT ? {} : { fromAccountId: account }),
    });
    return null;
  } catch (error) {
    if (isInsufficientBalanceError(error)) {
      return insufficientBalanceMessage(error.data.accountName, error.data.balanceCents);
    }
    if (isUserFacingError(error)) {
      return error.data.message;
    }
    return SETTLE_DEBT_ERROR_MESSAGE;
  }
}

/**
 * Confirmation state and «Saldar deute» action of the «Per saldar» list (US4.3).
 * «Pagat des de» (US4.5): only the debtor chooses one of their accounts, and it
 * starts at the first one. Any other member records the payment «Sense compte».
 */
export function useSettleDebt(groupId: string) {
  const settleDebt = useMutation(api.groups.settleDebt);
  const user = useQuery(api.users.currentUser);
  const netWorth = useQuery(api.netWorth.list);
  // Until both load we cannot tell whether to ask «Pagat des de».
  const isReady = user !== undefined && netWorth !== undefined;
  const accounts = netWorth === undefined ? [] : selectAccountOptions(netWorth.assets);
  const [selected, setSelected] = useState<SettleTransfer | null>(null);
  const [account, setAccount] = useState<AccountChoice>(NO_ACCOUNT);
  const [isSettling, setIsSettling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function isDebtor(transfer: SettleTransfer): boolean {
    return transfer.fromUserId === user?._id;
  }

  function requestSettle(transfer: SettleTransfer) {
    setError(null);
    setAccount(isDebtor(transfer) ? defaultAccountChoice(accounts) : NO_ACCOUNT);
    setSelected(transfer);
  }

  function cancelSettle() {
    setSelected(null);
  }

  /** Another account may have enough balance, so the previous error goes away. */
  function chooseAccount(choice: AccountChoice) {
    setError(null);
    setAccount(choice);
  }

  async function confirmSettle() {
    if (selected === null) {
      return;
    }
    setIsSettling(true);
    setError(null);
    const message = await attemptSettleDebt(settleDebt, groupId, selected, account);
    setIsSettling(false);
    if (message === null) {
      setSelected(null);
      return;
    }
    setError(message);
  }

  return {
    isReady,
    accounts,
    selected,
    asksAccount: selected !== null && isDebtor(selected),
    account,
    chooseAccount,
    isSettling,
    error,
    requestSettle,
    cancelSettle,
    confirmSettle,
  };
}
