import type { AccountOption } from "../../lib/accountOptions";

/** A transfer needs an origin and a different destination (US3.6). */
export const MIN_ACCOUNTS_TO_TRANSFER = 2;

/**
 * Whether to show «Transferir entre comptes»: only with at least two open
 * accounts (`selectAccountOptions`), since closed ones cannot be picked (US3.5).
 */
export function canTransfer(accounts: readonly AccountOption[]): boolean {
  return accounts.length >= MIN_ACCOUNTS_TO_TRANSFER;
}
