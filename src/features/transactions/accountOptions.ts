import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { LIQUID_ASSET_TYPES } from "../../../convex/lib/assetTypes";

/** One choice of the «Compte» dropdown of the transaction form (US3.5). */
export type AccountOption = {
  id: Id<"assets">;
  /** Account name, or «{nom} (tancat)» for a closed account. */
  label: string;
  balanceCents: number;
};

/** Label of an account: closed accounts show as «{nom} (tancat)». */
export function accountLabel(account: Pick<Doc<"assets">, "name" | "closedAt">): string {
  return account.closedAt === undefined ? account.name : `${account.name} (tancat)`;
}

/**
 * Accounts the user can pick in the transaction form (US3.5): their bank
 * accounts and cash that are still open, in the order they come.
 * When editing a movement of a closed account, that account is kept too
 * (as «{nom} (tancat)») so saving the movement does not move it to «Sense compte».
 */
export function selectAccountOptions(
  assets: readonly Doc<"assets">[],
  currentAccountId?: Id<"assets">,
): AccountOption[] {
  return assets
    .filter(
      (asset) =>
        LIQUID_ASSET_TYPES.includes(asset.type) &&
        (asset.closedAt === undefined || asset._id === currentAccountId),
    )
    .map((asset) => ({
      id: asset._id,
      label: accountLabel(asset),
      balanceCents: asset.amountCents,
    }));
}

/**
 * Accounts of the «Compte» filter of the history (US3.5): every bank account
 * and cash, also the closed ones (as «{nom} (tancat)»), because their
 * movements are still in the history.
 */
export function selectHistoryAccounts(assets: readonly Doc<"assets">[]): AccountOption[] {
  return assets
    .filter((asset) => LIQUID_ASSET_TYPES.includes(asset.type))
    .map((asset) => ({
      id: asset._id,
      label: accountLabel(asset),
      balanceCents: asset.amountCents,
    }));
}

/**
 * Account of the movement the user added last (by creation time), if it is
 * still one of `options`; otherwise "" («Sense compte»). Used as the default
 * of a new movement (US3.5).
 */
export function lastUsedAccountId(
  transactions: readonly Pick<Doc<"transactions">, "_creationTime" | "accountId">[],
  options: readonly AccountOption[],
): Id<"assets"> | "" {
  let latest: Pick<Doc<"transactions">, "_creationTime" | "accountId"> | undefined;
  for (const transaction of transactions) {
    if (
      transaction.accountId !== undefined &&
      (latest === undefined || transaction._creationTime > latest._creationTime)
    ) {
      latest = transaction;
    }
  }
  const accountId = latest?.accountId;
  return accountId !== undefined && options.some((option) => option.id === accountId)
    ? accountId
    : "";
}
