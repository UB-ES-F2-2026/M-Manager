import type { Doc, Id } from "../../convex/_generated/dataModel";
import { LIQUID_ASSET_TYPES } from "../../convex/lib/assetTypes";

/**
 * One account the user can pick in any form (US3.5): a bank account or cash.
 * Shared by movements, transfers (US3.6), debt payments (US3.4) and groups (US4.5).
 */
export type AccountOption = {
  id: Id<"assets">;
  /** Account name, for messages such as «No hi ha prou saldo a {compte}». */
  name: string;
  /** What the dropdown shows: the name, or «{nom} (tancat)» for a closed account. */
  label: string;
  balanceCents: number;
};

/** Value of «Sense compte» in an account dropdown: no balance changes. */
export const NO_ACCOUNT = "";

/** What an account dropdown holds: an account, or «Sense compte» / nothing chosen. */
export type AccountChoice = Id<"assets"> | typeof NO_ACCOUNT;

/** Label of an account: closed accounts show as «{nom} (tancat)». */
export function accountLabel(account: Pick<Doc<"assets">, "name" | "closedAt">): string {
  return account.closedAt === undefined ? account.name : `${account.name} (tancat)`;
}

function toOption(asset: Doc<"assets">): AccountOption {
  return {
    id: asset._id,
    name: asset.name,
    label: accountLabel(asset),
    balanceCents: asset.amountCents,
  };
}

/**
 * Accounts the user can pick in a form: their bank accounts and cash that are
 * still open, in the order they come (`netWorth.list`).
 * When editing something of a closed account, pass its id in `keepAccountIds`:
 * that account is kept (as «{nom} (tancat)») so saving does not change it.
 */
export function selectAccountOptions(
  assets: readonly Doc<"assets">[],
  ...keepAccountIds: (Id<"assets"> | undefined)[]
): AccountOption[] {
  return assets
    .filter(
      (asset) =>
        LIQUID_ASSET_TYPES.includes(asset.type) &&
        (asset.closedAt === undefined || keepAccountIds.includes(asset._id)),
    )
    .map(toOption);
}

/**
 * Accounts of the «Compte» filter of the history (US3.5): every bank account
 * and cash, also the closed ones (as «{nom} (tancat)»), because their
 * movements are still in the history.
 */
export function selectHistoryAccounts(assets: readonly Doc<"assets">[]): AccountOption[] {
  return assets.filter((asset) => LIQUID_ASSET_TYPES.includes(asset.type)).map(toOption);
}

/** The first account, or «Sense compte» when the user has none (US4.5). */
export function defaultAccountChoice(accounts: readonly AccountOption[]): AccountChoice {
  return accounts[0]?.id ?? NO_ACCOUNT;
}

/**
 * Account of the movement the user added last (by creation time), if it is
 * still one of `options`; otherwise «Sense compte». Used as the default of a
 * new movement (US3.5).
 */
export function lastUsedAccountId(
  transactions: readonly Pick<Doc<"transactions">, "_creationTime" | "accountId">[],
  options: readonly AccountOption[],
): AccountChoice {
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
    : NO_ACCOUNT;
}
