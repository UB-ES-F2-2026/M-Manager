import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import {
  LIQUID_ASSET_TYPES,
  assetTypeValidator,
  type AssetType,
} from "./lib/assetTypes";
import { requireAuthUserId } from "./lib/auth";
import { requireOwnedDocument } from "./lib/ownership";

type NetWorthErrorCode =
  | "INVALID_AMOUNT"
  | "INVALID_NAME"
  | "INVALID_CONCEPT"
  | "INVALID_DUE_DATE"
  | "INVALID_ACCOUNT"
  | "ACCOUNT_CLOSED"
  | "ACCOUNT_NOT_EMPTY"
  | "ACCOUNT_HAS_MOVEMENTS";

/** Cap for asset names and debt concepts shown in the UI. */
export const MAX_LABEL_LENGTH = 80;

const AMOUNT_MESSAGE = "L'import ha de ser més gran que zero.";

function throwNetWorthError(code: NetWorthErrorCode, message: string): never {
  throw new ConvexError({ code, message });
}

/** Amounts are stored as positive integer cents (README §6). */
function assertPositiveAmountCents(amountCents: number): void {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throwNetWorthError("INVALID_AMOUNT", AMOUNT_MESSAGE);
  }
}

function assertLabel(
  value: string,
  code: "INVALID_NAME" | "INVALID_CONCEPT",
  emptyMessage: string,
  tooLongMessage: string,
): string {
  const trimmed = value.trim();
  if (trimmed.length < 1) {
    throwNetWorthError(code, emptyMessage);
  }
  if (trimmed.length > MAX_LABEL_LENGTH) {
    throwNetWorthError(code, tooLongMessage);
  }
  return trimmed;
}

function assertName(name: string): string {
  return assertLabel(
    name,
    "INVALID_NAME",
    "El nom de l'actiu és obligatori.",
    "El nom de l'actiu és massa llarg.",
  );
}

function assertConcept(concept: string): string {
  return assertLabel(
    concept,
    "INVALID_CONCEPT",
    "El concepte del deute és obligatori.",
    "El concepte del deute és massa llarg.",
  );
}

/**
 * An account's balance may be exactly 0 (US3.5), so it can be adjusted by
 * hand to match the bank and then closed. Other assets stay above 0.
 */
function assertAssetAmountCents(type: AssetType, amountCents: number): void {
  if (!LIQUID_ASSET_TYPES.includes(type)) {
    assertPositiveAmountCents(amountCents);
    return;
  }
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throwNetWorthError("INVALID_AMOUNT", "L'import no pot ser negatiu.");
  }
}

/** Whether any movement uses this account (US3.5). */
async function accountHasMovements(
  ctx: QueryCtx,
  accountId: Id<"assets">,
): Promise<boolean> {
  const movement = await ctx.db
    .query("transactions")
    .withIndex("by_account_and_date", (q) => q.eq("accountId", accountId))
    .first();
  return movement !== null;
}

function throwAccountClosed(): never {
  throwNetWorthError("ACCOUNT_CLOSED", "Aquest compte està tancat.");
}

/** Due dates are integer timestamps in milliseconds (README §6). */
function assertDueDate(dueDate: number): void {
  if (
    !Number.isInteger(dueDate) ||
    Number.isNaN(new Date(dueDate).getTime())
  ) {
    throwNetWorthError(
      "INVALID_DUE_DATE",
      "La data de venciment no és vàlida.",
    );
  }
}

/** Lists the signed-in user's assets and debts (US3.2). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAuthUserId(ctx);

    const assets = await ctx.db
      .query("assets")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const debts = await ctx.db
      .query("debts")
      .withIndex("by_user_and_dueDate", (q) => q.eq("userId", userId))
      .collect();

    return { assets, debts };
  },
});

/**
 * Net worth and liquidity of the signed-in user (US3.3).
 * - `netWorthCents` = all assets − all debts. Can be negative.
 * - `liquidityCents` = assets of a liquid type (bank accounts and cash).
 * With no assets or debts both are 0. Being a query, the home card
 * updates on its own when an asset or a debt changes.
 */
export const summary = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAuthUserId(ctx);

    const assets = await ctx.db
      .query("assets")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const debts = await ctx.db
      .query("debts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    let assetsCents = 0;
    let liquidityCents = 0;
    for (const asset of assets) {
      assetsCents += asset.amountCents;
      if (LIQUID_ASSET_TYPES.includes(asset.type)) {
        liquidityCents += asset.amountCents;
      }
    }

    let debtsCents = 0;
    for (const debt of debts) {
      debtsCents += debt.amountCents;
    }

    return { netWorthCents: assetsCents - debtsCents, liquidityCents };
  },
});

/**
 * The caller's asset or debt with this id, or null when the id is malformed,
 * belongs to another table, was deleted or is someone else's.
 */
async function getOwnedOrNull<TableName extends "assets" | "debts">(
  ctx: QueryCtx,
  table: TableName,
  rawId: string,
): Promise<Doc<TableName> | null> {
  const userId = await requireAuthUserId(ctx);
  const id = ctx.db.normalizeId(table, rawId);
  if (id === null) {
    return null;
  }
  const document = await ctx.db.get(id);
  if (document === null || document.userId !== userId) {
    return null;
  }
  return document;
}

/** Loads one asset into the edit screen (US3.2 AC3). The id comes from the URL. */
export const getAsset = query({
  args: { assetId: v.string() },
  handler: async (ctx, { assetId }) => getOwnedOrNull(ctx, "assets", assetId),
});

/** Loads one debt into the edit screen (US3.2 AC3). The id comes from the URL. */
export const getDebt = query({
  args: { debtId: v.string() },
  handler: async (ctx, { debtId }) => getOwnedOrNull(ctx, "debts", debtId),
});

/** Creates an asset for the signed-in user (US3.2 AC1). */
export const createAsset = mutation({
  args: {
    name: v.string(),
    type: assetTypeValidator,
    amountCents: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const name = assertName(args.name);
    assertPositiveAmountCents(args.amountCents);

    return await ctx.db.insert("assets", {
      userId,
      name,
      type: args.type,
      amountCents: args.amountCents,
    });
  },
});

/**
 * Updates an owned asset (US3.2 AC3). An account's balance can be set by
 * hand, also to 0, to match the bank; this is not a movement (US3.5).
 * A closed account cannot be edited, and an account with movements must
 * stay a bank account or cash so its movements keep working.
 */
export const updateAsset = mutation({
  args: {
    assetId: v.id("assets"),
    name: v.string(),
    type: assetTypeValidator,
    amountCents: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const asset = await requireOwnedDocument(
      ctx,
      userId,
      args.assetId,
      "No s'ha trobat aquest actiu.",
    );
    if (asset.closedAt !== undefined) {
      throwAccountClosed();
    }
    const name = assertName(args.name);
    assertAssetAmountCents(args.type, args.amountCents);
    if (
      LIQUID_ASSET_TYPES.includes(asset.type) &&
      !LIQUID_ASSET_TYPES.includes(args.type) &&
      (await accountHasMovements(ctx, asset._id))
    ) {
      throwNetWorthError(
        "ACCOUNT_HAS_MOVEMENTS",
        "Aquest compte té moviments i ha de continuar sent un compte bancari o l'efectiu.",
      );
    }

    await ctx.db.patch(args.assetId, {
      name,
      type: args.type,
      amountCents: args.amountCents,
    });
  },
});

/**
 * Deletes an owned asset (US3.2 AC3). An account with movements cannot be
 * deleted, only closed (US3.5), so its movements keep their account.
 */
export const removeAsset = mutation({
  args: { assetId: v.id("assets") },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    await requireOwnedDocument(
      ctx,
      userId,
      args.assetId,
      "No s'ha trobat aquest actiu.",
    );
    if (await accountHasMovements(ctx, args.assetId)) {
      throwNetWorthError(
        "ACCOUNT_HAS_MOVEMENTS",
        "Aquest compte té moviments i no es pot esborrar. Tanca'l en lloc d'esborrar-lo.",
      );
    }
    await ctx.db.delete(args.assetId);
  },
});

/**
 * Closes one of the user's accounts (US3.5): a bank account or cash with
 * balance 0. A closed account no longer shows up in forms nor in «Actius i
 * deutes», and no movement can change its balance. Its movements keep it.
 */
export const closeAccount = mutation({
  args: { assetId: v.id("assets") },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const account = await requireOwnedDocument(
      ctx,
      userId,
      args.assetId,
      "No s'ha trobat aquest compte.",
    );
    if (!LIQUID_ASSET_TYPES.includes(account.type)) {
      throwNetWorthError(
        "INVALID_ACCOUNT",
        "Només es pot tancar un compte bancari o l'efectiu.",
      );
    }
    if (account.closedAt !== undefined) {
      throwAccountClosed();
    }
    if (account.amountCents !== 0) {
      throwNetWorthError(
        "ACCOUNT_NOT_EMPTY",
        "Només es pot tancar un compte amb saldo 0.",
      );
    }

    await ctx.db.patch(args.assetId, { closedAt: Date.now() });
  },
});

/** Creates a debt for the signed-in user (US3.2 AC2). */
export const createDebt = mutation({
  args: {
    concept: v.string(),
    amountCents: v.number(),
    dueDate: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const concept = assertConcept(args.concept);
    assertPositiveAmountCents(args.amountCents);
    assertDueDate(args.dueDate);

    return await ctx.db.insert("debts", {
      userId,
      concept,
      amountCents: args.amountCents,
      dueDate: args.dueDate,
    });
  },
});

/** Updates an owned debt (US3.2 AC3). */
export const updateDebt = mutation({
  args: {
    debtId: v.id("debts"),
    concept: v.string(),
    amountCents: v.number(),
    dueDate: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    await requireOwnedDocument(
      ctx,
      userId,
      args.debtId,
      "No s'ha trobat aquest deute.",
    );
    const concept = assertConcept(args.concept);
    assertPositiveAmountCents(args.amountCents);
    assertDueDate(args.dueDate);

    await ctx.db.patch(args.debtId, {
      concept,
      amountCents: args.amountCents,
      dueDate: args.dueDate,
    });
  },
});

/** Deletes an owned debt (US3.2 AC3). */
export const removeDebt = mutation({
  args: { debtId: v.id("debts") },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    await requireOwnedDocument(
      ctx,
      userId,
      args.debtId,
      "No s'ha trobat aquest deute.",
    );
    await ctx.db.delete(args.debtId);
  },
});
