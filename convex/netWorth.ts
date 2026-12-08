import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { LIQUID_ASSET_TYPES, assetTypeValidator } from "./lib/assetTypes";
import { requireAuthUserId } from "./lib/auth";
import { requireOwnedDocument } from "./lib/ownership";

type NetWorthErrorCode =
  | "INVALID_AMOUNT"
  | "INVALID_NAME"
  | "INVALID_CONCEPT"
  | "INVALID_DUE_DATE"
  | "DEBT_HAS_PAYMENTS";

/** Cap for asset names and debt concepts shown in the UI. */
export const MAX_LABEL_LENGTH = 80;

const AMOUNT_MESSAGE = "L'import ha de ser més gran que zero.";
const DEBT_AMOUNT_MESSAGE = "L'import no pot ser negatiu.";

function throwNetWorthError(code: NetWorthErrorCode, message: string): never {
  throw new ConvexError({ code, message });
}

/** Amounts are stored as positive integer cents (README §6). */
function assertPositiveAmountCents(amountCents: number): void {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throwNetWorthError("INVALID_AMOUNT", AMOUNT_MESSAGE);
  }
}

/**
 * Debt amounts when editing (US3.4): integer cents ≥ 0. Unlike
 * `assertPositiveAmountCents`, 0 is allowed, because it pays the debt off.
 */
function assertDebtAmountCents(amountCents: number): void {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throwNetWorthError("INVALID_AMOUNT", DEBT_AMOUNT_MESSAGE);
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

/** What a debt has been paid so far: the sum of its payments (US3.4). */
async function paidCentsOf(ctx: QueryCtx, debtId: Id<"debts">): Promise<number> {
  const payments = await ctx.db
    .query("debtPayments")
    .withIndex("by_debt_and_date", (q) => q.eq("debtId", debtId))
    .collect();
  return payments.reduce((total, payment) => total + payment.amountCents, 0);
}

/**
 * Adds `paidCents` to each debt, for its progress bar (US3.4). The initial
 * amount is not stored: it is `paidCents + amountCents` (paid + still pending),
 * so progress = `paidCents / (paidCents + amountCents)`.
 */
async function withPaidCents<T extends Doc<"debts">>(
  ctx: QueryCtx,
  debts: T[],
): Promise<(T & { paidCents: number })[]> {
  return Promise.all(
    debts.map(async (debt) => ({ ...debt, paidCents: await paidCentsOf(ctx, debt._id) })),
  );
}

/**
 * Lists the signed-in user's assets and debts (US3.2).
 * Paid-off debts are left out (US3.4 AC4): see `listPaidOff`.
 * Each debt carries `paidCents` for its progress bar (US3.4).
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAuthUserId(ctx);

    const assets = await ctx.db
      .query("assets")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const debts = (
      await ctx.db
        .query("debts")
        .withIndex("by_user_and_dueDate", (q) => q.eq("userId", userId))
        .collect()
    ).filter((debt) => debt.paidOffAt === undefined);

    return { assets, debts: await withPaidCents(ctx, debts) };
  },
});

/**
 * The signed-in user's paid-off debts, for «Deutes liquidats» (US3.4):
 * «Liquidat el {data}» from `paidOffAt`, most recently paid off first.
 * Each debt carries `paidCents`, the sum of its payments; it can be 0 when the
 * debt was paid off by editing its amount to 0, without any payment.
 */
export const listPaidOff = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAuthUserId(ctx);

    const debts = (
      await ctx.db
        .query("debts")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect()
    )
      .filter(
        (debt): debt is Doc<"debts"> & { paidOffAt: number } => debt.paidOffAt !== undefined,
      )
      .sort((a, b) => b.paidOffAt - a.paidOffAt);

    return withPaidCents(ctx, debts);
  },
});

/**
 * Net worth and liquidity of the signed-in user (US3.3).
 * - `netWorthCents` = all assets − pending debts. Can be negative.
 *   Paid-off debts are left out (US3.4 AC4).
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
      if (debt.paidOffAt !== undefined) {
        continue;
      }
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

/** Updates an owned asset (US3.2 AC3). */
export const updateAsset = mutation({
  args: {
    assetId: v.id("assets"),
    name: v.string(),
    type: assetTypeValidator,
    amountCents: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    await requireOwnedDocument(
      ctx,
      userId,
      args.assetId,
      "No s'ha trobat aquest actiu.",
    );
    const name = assertName(args.name);
    assertPositiveAmountCents(args.amountCents);

    await ctx.db.patch(args.assetId, {
      name,
      type: args.type,
      amountCents: args.amountCents,
    });
  },
});

/** Deletes an owned asset (US3.2 AC3). */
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
    await ctx.db.delete(args.assetId);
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

/**
 * Updates an owned debt (US3.2 AC3). `amountCents` is what is still pending
 * and may be 0 (US3.4), which decides `paidOffAt`:
 * - pending → 0: the debt is paid off now (`paidOffAt` = `Date.now()`).
 * - paid off → 0: it stays paid off and keeps its `paidOffAt`.
 * - paid off → more than 0: it is pending again (`paidOffAt` is removed).
 * - pending → more than 0: it stays pending.
 * Editing never moves money from any account: only a payment
 * (`debtPayments.record`) does.
 */
export const updateDebt = mutation({
  args: {
    debtId: v.id("debts"),
    concept: v.string(),
    amountCents: v.number(),
    dueDate: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const debt = await requireOwnedDocument(
      ctx,
      userId,
      args.debtId,
      "No s'ha trobat aquest deute.",
    );
    const concept = assertConcept(args.concept);
    assertDueDate(args.dueDate);
    assertDebtAmountCents(args.amountCents);

    // `undefined` removes the field in a patch: that is how a debt reopens.
    let paidOffAt: number | undefined;
    if (args.amountCents === 0) {
      paidOffAt = debt.paidOffAt ?? Date.now();
    }
    await ctx.db.patch(args.debtId, {
      concept,
      amountCents: args.amountCents,
      dueDate: args.dueDate,
      paidOffAt,
    });
  },
});

/**
 * Deletes an owned debt (US3.2 AC3). A debt with any payment cannot be
 * deleted (`DEBT_HAS_PAYMENTS`), so its payment history is kept (US3.4).
 */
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
    const payment = await ctx.db
      .query("debtPayments")
      .withIndex("by_debt_and_date", (q) => q.eq("debtId", args.debtId))
      .first();
    if (payment !== null) {
      throwNetWorthError(
        "DEBT_HAS_PAYMENTS",
        "Aquest deute té pagaments i no es pot esborrar.",
      );
    }
    await ctx.db.delete(args.debtId);
  },
});
