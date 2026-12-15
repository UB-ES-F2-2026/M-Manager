import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { LIQUID_ASSET_TYPES } from "./assetTypes";
import { requireOwnedDocument } from "./ownership";

/** Errors of an account balance change, besides NOT_FOUND. */
export type AccountBalanceErrorCode =
  | "INVALID_ACCOUNT"
  | "INSUFFICIENT_BALANCE"
  | "ACCOUNT_CLOSED";

export const ACCOUNT_NOT_FOUND_MESSAGE = "No s'ha trobat aquest compte.";

/**
 * Loads one of the user's accounts (US3.5): an asset of type `bankAccount` or
 * `cash`. Any other asset type fails with `INVALID_ACCOUNT`.
 */
export async function requireOwnedAccount(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  accountId: Id<"assets">,
): Promise<Doc<"assets">> {
  const account = await requireOwnedDocument(
    ctx,
    userId,
    accountId,
    ACCOUNT_NOT_FOUND_MESSAGE,
  );
  if (!LIQUID_ASSET_TYPES.includes(account.type)) {
    throw new ConvexError({
      code: "INVALID_ACCOUNT" satisfies AccountBalanceErrorCode,
      message: "Només es pot fer servir un compte bancari o l'efectiu.",
    });
  }
  return account;
}

/**
 * Adds `deltaCents` (negative to take money out) to the balance of each
 * account, which is the asset's `amountCents`. Every account is checked before
 * any balance is written. A balance may end at exactly 0, never below:
 * `INSUFFICIENT_BALANCE` carries `balanceCents` and `accountName` so the UI
 * can finish «No hi ha prou saldo a {compte} (X €).», as in US3.4.
 *
 * Callers that move money between accounts add up the deltas per account
 * first, so an edit that leaves an account unchanged never fails on it.
 * Accounts whose net change is 0 are skipped, so an edit that does not touch
 * the money never fails, even on a closed account.
 * A closed account's balance cannot change: `ACCOUNT_CLOSED` (US3.5 / #255).
 */
export async function applyAccountDeltas(
  ctx: MutationCtx,
  userId: Id<"users">,
  deltas: ReadonlyMap<Id<"assets">, number>,
): Promise<void> {
  const changes: { account: Doc<"assets">; deltaCents: number }[] = [];
  for (const [accountId, deltaCents] of deltas) {
    if (deltaCents === 0) {
      continue;
    }
    const account = await requireOwnedAccount(ctx, userId, accountId);
    if (account.closedAt !== undefined) {
      throw new ConvexError({
        code: "ACCOUNT_CLOSED" satisfies AccountBalanceErrorCode,
        message: `El compte ${account.name} està tancat.`,
        accountName: account.name,
      });
    }
    if (account.amountCents + deltaCents < 0) {
      throw new ConvexError({
        code: "INSUFFICIENT_BALANCE" satisfies AccountBalanceErrorCode,
        message: "No hi ha prou saldo al compte.",
        balanceCents: account.amountCents,
        accountName: account.name,
      });
    }
    changes.push({ account, deltaCents });
  }

  for (const { account, deltaCents } of changes) {
    await ctx.db.patch(account._id, {
      amountCents: account.amountCents + deltaCents,
    });
  }
}
