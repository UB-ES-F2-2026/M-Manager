import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { LIQUID_ASSET_TYPES } from "./lib/assetTypes";
import { requireAuthUserId } from "./lib/auth";
import { assertValidDateRange } from "./lib/dateRange";
import { requireOwnedDocument } from "./lib/ownership";
import { recurrenceInputValidator } from "./lib/recurrenceFrequencies";
import {
  deleteRuleForSourceTransaction,
  upsertRuleForTransaction,
} from "./lib/recurringRules";
import { transactionCategoryValidator } from "./lib/transactionCategories";
import {
  assertValidAmountCents,
  assertValidConcept,
  assertValidDate,
} from "./lib/validation";

const NOT_FOUND_MESSAGE = "No s'ha trobat aquest moviment.";
const ACCOUNT_NOT_FOUND_MESSAGE = "No s'ha trobat aquest compte.";

/** Fields the user fills in, shared by create and update. */
const transactionFields = {
  type: v.union(v.literal("expense"), v.literal("income")),
  amountCents: v.number(),
  date: v.number(),
  category: transactionCategoryValidator,
  concept: v.string(),
  /** Bank account or cash the money goes out of or into (US3.5). Missing means «Sense compte». */
  accountId: v.optional(v.id("assets")),
};

/**
 * Optional recurrence from the transaction form (US2.5).
 * - omit / undefined: leave recurrence unchanged (create = no rule)
 * - object: create or update the rule
 * - null (update only): remove the rule without deleting past movements
 */
const recurrenceArg = {
  recurrence: v.optional(v.union(recurrenceInputValidator, v.null())),
};

/** The fields of `transactionFields`, as the handlers receive them. */
type TransactionInput = {
  type: "expense" | "income";
  amountCents: number;
  date: number;
  category: typeof transactionCategoryValidator.type;
  concept: string;
  accountId?: Id<"assets">;
};

/**
 * Loads one of the user's accounts (US3.5): an asset of type `bankAccount` or
 * `cash`. Any other asset type fails with `INVALID_ACCOUNT`.
 * Same rules as `requireOwnedAccount` in convex/lib/accountBalance.ts (US3.6);
 * #255 will use that one.
 */
async function requireOwnedAccount(
  ctx: QueryCtx,
  userId: Id<"users">,
  accountId: Id<"assets">,
): Promise<Doc<"assets">> {
  const account = await requireOwnedDocument(ctx, userId, accountId, ACCOUNT_NOT_FOUND_MESSAGE);
  if (!LIQUID_ASSET_TYPES.includes(account.type)) {
    throw new ConvexError({
      code: "INVALID_ACCOUNT",
      message: "Només es pot fer servir un compte bancari o l'efectiu.",
    });
  }
  return account;
}

/**
 * Validates the user's fields and returns them ready to store (trimmed
 * concept). The account, if any, must be one of the user's accounts (US3.5).
 */
async function validateTransactionFields(
  ctx: QueryCtx,
  userId: Id<"users">,
  fields: TransactionInput,
) {
  assertValidAmountCents(fields.amountCents);
  assertValidDate(fields.date);
  const concept = assertValidConcept(fields.concept);
  if (fields.accountId !== undefined) {
    await requireOwnedAccount(ctx, userId, fields.accountId);
  }
  return { ...fields, concept };
}

/**
 * Adds a movement's effect on its account to `deltas`: an income adds its
 * amount and an expense takes it away (US3.5). `sign` -1 undoes the effect.
 * «Sense compte» movements change nothing.
 */
function addTransactionDelta(
  deltas: Map<Id<"assets">, number>,
  transaction: Pick<Doc<"transactions">, "type" | "amountCents" | "accountId">,
  sign: 1 | -1,
): void {
  if (transaction.accountId === undefined) {
    return;
  }
  const effect =
    transaction.type === "income" ? transaction.amountCents : -transaction.amountCents;
  deltas.set(
    transaction.accountId,
    (deltas.get(transaction.accountId) ?? 0) + sign * effect,
  );
}

/**
 * Adds each delta to its account's balance (the asset's `amountCents`).
 * Every account is checked before any balance is written. A balance may end
 * at exactly 0, never below: `INSUFFICIENT_BALANCE` carries `balanceCents` and
 * `accountName` for «No hi ha prou saldo a {compte} (X €).» (US3.5).
 * Accounts whose net change is 0 are skipped, so an edit that does not touch
 * the money never fails, even on a closed account.
 * A closed account's balance cannot change: `ACCOUNT_CLOSED` (US3.5).
 * Same rules as `applyAccountDeltas` in convex/lib/accountBalance.ts (US3.6);
 * #255 will use that one.
 */
async function applyAccountDeltas(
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
        code: "ACCOUNT_CLOSED",
        message: `El compte ${account.name} està tancat.`,
        accountName: account.name,
      });
    }
    if (account.amountCents + deltaCents < 0) {
      throw new ConvexError({
        code: "INSUFFICIENT_BALANCE",
        message: "No hi ha prou saldo al compte.",
        balanceCents: account.amountCents,
        accountName: account.name,
      });
    }
    changes.push({ account, deltaCents });
  }

  for (const { account, deltaCents } of changes) {
    await ctx.db.patch(account._id, { amountCents: account.amountCents + deltaCents });
  }
}

/**
 * Transaction history of the signed-in user, newest first (US2.3).
 * Optional filters: date range (`from`/`to`, ms, inclusive) and category.
 */
export const list = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    category: v.optional(transactionCategoryValidator),
  },
  handler: async (ctx, { from, to, category }) => {
    const userId = await requireAuthUserId(ctx);
    assertValidDateRange(from, to);

    const transactions = await ctx.db
      .query("transactions")
      .withIndex("by_user_and_date", (q) => {
        const byUser = q.eq("userId", userId);
        if (from !== undefined && to !== undefined) {
          return byUser.gte("date", from).lte("date", to);
        }
        if (from !== undefined) {
          return byUser.gte("date", from);
        }
        if (to !== undefined) {
          return byUser.lte("date", to);
        }
        return byUser;
      })
      .order("desc")
      .collect();

    // No index on category: the date range already limits the rows we read.
    return category === undefined
      ? transactions
      : transactions.filter((transaction) => transaction.category === category);
  },
});

/**
 * Income, expenses and savings (income − expenses) of the signed-in user
 * for one month (US2.4). Savings can be negative.
 *
 * The client sends the month bounds in ms (both inclusive), because the
 * month depends on the user's timezone and Convex runs in UTC.
 * Being a query, the result updates on its own when a transaction changes.
 */
export const monthlySavings = query({
  args: {
    monthStart: v.number(),
    monthEnd: v.number(),
  },
  handler: async (ctx, { monthStart, monthEnd }) => {
    const userId = await requireAuthUserId(ctx);
    assertValidDateRange(monthStart, monthEnd);

    const transactions = await ctx.db
      .query("transactions")
      .withIndex("by_user_and_date", (q) =>
        q.eq("userId", userId).gte("date", monthStart).lte("date", monthEnd),
      )
      .collect();

    let incomeCents = 0;
    let expenseCents = 0;
    for (const transaction of transactions) {
      if (transaction.type === "income") {
        incomeCents += transaction.amountCents;
      } else {
        expenseCents += transaction.amountCents;
      }
    }

    return { incomeCents, expenseCents, savingsCents: incomeCents - expenseCents };
  },
});

/**
 * Registers an income or expense for the signed-in user (US2.1 / US2.5).
 * With an account, its balance changes at the same time (US3.5): an income
 * adds the amount and an expense takes it away. An expense that would leave
 * the account below 0 fails with `INSUFFICIENT_BALANCE` and nothing is saved.
 * «Sense compte» movements change no balance.
 */
export const create = mutation({
  args: {
    ...transactionFields,
    ...recurrenceArg,
  },
  handler: async (ctx, { recurrence, ...args }) => {
    const userId = await requireAuthUserId(ctx);
    const fields = await validateTransactionFields(ctx, userId, args);

    const deltas = new Map<Id<"assets">, number>();
    addTransactionDelta(deltas, fields, 1);
    await applyAccountDeltas(ctx, userId, deltas);

    const transactionId = await ctx.db.insert("transactions", {
      userId,
      ...fields,
    });

    if (recurrence) {
      await upsertRuleForTransaction(ctx, {
        userId,
        sourceTransactionId: transactionId,
        snapshot: fields,
        recurrence,
        sourceDateMs: fields.date,
      });
    }

    return transactionId;
  },
});

/**
 * Edits one of the signed-in user's transactions (US2.2 / US2.5).
 * Balances are corrected (US3.5): the old effect is undone and the new one
 * applied, adding up the net change of each account, so changing the amount,
 * the type or the account works the same way. If any account would end below
 * 0, nothing is saved. Without `accountId` the movement becomes «Sense compte».
 * Only this transaction changes: a linked rule keeps its payment data, and the
 * recurrence switch can only change its frequency and day (US2.6).
 */
export const update = mutation({
  args: {
    transactionId: v.id("transactions"),
    ...transactionFields,
    ...recurrenceArg,
  },
  handler: async (ctx, { transactionId, recurrence, ...args }) => {
    const userId = await requireAuthUserId(ctx);
    const previous = await requireOwnedDocument(ctx, userId, transactionId, NOT_FOUND_MESSAGE);
    const fields = await validateTransactionFields(ctx, userId, args);

    const deltas = new Map<Id<"assets">, number>();
    addTransactionDelta(deltas, previous, -1);
    addTransactionDelta(deltas, fields, 1);
    await applyAccountDeltas(ctx, userId, deltas);

    // An omitted optional arg is missing from `fields`, and a missing key would
    // keep the old account in the patch. `undefined` removes it.
    await ctx.db.patch(transactionId, { ...fields, accountId: fields.accountId });

    if (recurrence === null) {
      await deleteRuleForSourceTransaction(ctx, transactionId);
    } else if (recurrence !== undefined) {
      await upsertRuleForTransaction(ctx, {
        userId,
        sourceTransactionId: transactionId,
        snapshot: fields,
        recurrence,
        sourceDateMs: fields.date,
      });
    }
  },
});

/**
 * Deletes one of the signed-in user's transactions (US2.2). Its effect on the
 * account is undone (US3.5): deleting an expense gives the money back, and
 * deleting an income takes it away. If that would leave the account below 0
 * (the income was already spent), nothing is deleted.
 */
export const remove = mutation({
  args: { transactionId: v.id("transactions") },
  handler: async (ctx, { transactionId }) => {
    const userId = await requireAuthUserId(ctx);
    const transaction = await requireOwnedDocument(ctx, userId, transactionId, NOT_FOUND_MESSAGE);

    const deltas = new Map<Id<"assets">, number>();
    addTransactionDelta(deltas, transaction, -1);
    await applyAccountDeltas(ctx, userId, deltas);

    await deleteRuleForSourceTransaction(ctx, transactionId);
    await ctx.db.delete(transactionId);
  },
});

/**
 * One of the signed-in user's transactions, to fill the edit form (US2.2).
 * Returns null when the id is malformed, missing or another user's, so the
 * screen can show "not found" without revealing which case it was.
 */
export const get = query({
  args: { transactionId: v.string() },
  handler: async (ctx, { transactionId }) => {
    const userId = await requireAuthUserId(ctx);
    const id = ctx.db.normalizeId("transactions", transactionId);
    if (id === null) {
      return null;
    }
    const transaction = await ctx.db.get(id);
    if (transaction === null || transaction.userId !== userId) {
      return null;
    }
    return transaction;
  },
});
