import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { LIQUID_ASSET_TYPES } from "../../../convex/lib/assetTypes";

/** One account the user can pick (US4.5): a bank account or cash. */
export type AccountOption = { _id: Id<"assets">; name: string };

/** Value of «Sense compte» in an account dropdown: no balance changes. */
export const NO_ACCOUNT = "";

export type AccountChoice = Id<"assets"> | typeof NO_ACCOUNT;

/**
 * The user's accounts among their assets (`netWorth.list`), in the same order:
 * only `bankAccount` and `cash`, like the backend accepts (US3.5).
 */
export function accountOptions(assets: readonly Doc<"assets">[]): AccountOption[] {
  return assets
    .filter((asset) => LIQUID_ASSET_TYPES.includes(asset.type))
    .map((asset) => ({ _id: asset._id, name: asset.name }));
}

/** The first account, or «Sense compte» when the user has none. */
export function defaultAccountChoice(accounts: readonly AccountOption[]): AccountChoice {
  return accounts[0]?._id ?? NO_ACCOUNT;
}
