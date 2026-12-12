import type { Doc } from "../../../convex/_generated/dataModel";
import { LIQUID_ASSET_TYPES } from "../../../convex/lib/assetTypes";

/** A transfer needs an origin and a different destination (US3.6). */
export const MIN_ACCOUNTS_TO_TRANSFER = 2;

/**
 * The user's accounts that can send or receive a transfer (US3.5 / US3.6):
 * assets of type bank account or cash, the same ones the backend accepts.
 */
export function selectTransferAccounts(assets: readonly Doc<"assets">[]): Doc<"assets">[] {
  return assets.filter((asset) => LIQUID_ASSET_TYPES.includes(asset.type));
}

/** Whether to show «Transferir entre comptes»: only with at least two accounts. */
export function canTransfer(accounts: readonly Doc<"assets">[]): boolean {
  return accounts.length >= MIN_ACCOUNTS_TO_TRANSFER;
}
