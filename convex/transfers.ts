import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { applyAccountDeltas, requireOwnedAccount } from "./lib/accountBalance";
import { requireAuthUserId } from "./lib/auth";
import { assertValidDateRange } from "./lib/dateRange";
import { requireOwnedDocument } from "./lib/ownership";
import {
  assertValidAmountCents,
  assertValidConcept,
  assertValidDate,
} from "./lib/validation";

const NOT_FOUND_MESSAGE = "No s'ha trobat aquesta transferència.";

/** Concept stored when the user leaves it empty (US3.6). */
export const DEFAULT_TRANSFER_CONCEPT = "Transferència";

/** Fields the user fills in, shared by create and update. */
const transferFields = {
  fromAccountId: v.id("assets"),
  toAccountId: v.id("assets"),
  amountCents: v.number(),
  date: v.number(),
  /** Optional: empty or missing becomes «Transferència». */
  concept: v.optional(v.string()),
};

type TransferInput = {
  fromAccountId: Id<"assets">;
  toAccountId: Id<"assets">;
  amountCents: number;
  date: number;
  concept?: string;
};

/**
 * Validates the user's fields and returns them ready to store. Both accounts
 * must be the user's accounts (bank account or cash) and different.
 */
async function validateTransferFields(
  ctx: QueryCtx,
  userId: Id<"users">,
  fields: TransferInput,
) {
  if (fields.fromAccountId === fields.toAccountId) {
    throw new ConvexError({
      code: "SAME_ACCOUNT",
      message: "El compte d'origen i el de destí han de ser diferents.",
    });
  }
  await requireOwnedAccount(ctx, userId, fields.fromAccountId);
  await requireOwnedAccount(ctx, userId, fields.toAccountId);
  assertValidAmountCents(fields.amountCents);
  assertValidDate(fields.date);

  const concept =
    fields.concept === undefined || fields.concept.trim() === ""
      ? DEFAULT_TRANSFER_CONCEPT
      : assertValidConcept(fields.concept);

  return {
    fromAccountId: fields.fromAccountId,
    toAccountId: fields.toAccountId,
    amountCents: fields.amountCents,
    date: fields.date,
    concept,
  };
}

/** Adds what a transfer moves to the per-account deltas (`sign` -1 undoes it). */
function addTransferDeltas(
  deltas: Map<Id<"assets">, number>,
  transfer: Pick<Doc<"transfers">, "fromAccountId" | "toAccountId" | "amountCents">,
  sign: 1 | -1,
) {
  const add = (accountId: Id<"assets">, cents: number) =>
    deltas.set(accountId, (deltas.get(accountId) ?? 0) + cents);
  add(transfer.fromAccountId, -sign * transfer.amountCents);
  add(transfer.toAccountId, sign * transfer.amountCents);
}

/**
 * Moves money from one of the signed-in user's accounts to another (US3.6).
 * The origin loses the amount and the destination gains it in the same
 * mutation, so if anything fails nothing is saved. It is not a movement:
 * nothing is written to `transactions`. Returns the id of the new transfer.
 */
export const create = mutation({
  args: transferFields,
  handler: async (ctx, args) => {
    const userId = await requireAuthUserId(ctx);
    const fields = await validateTransferFields(ctx, userId, args);

    const deltas = new Map<Id<"assets">, number>();
    addTransferDeltas(deltas, fields, 1);
    await applyAccountDeltas(ctx, userId, deltas);

    return await ctx.db.insert("transfers", { userId, ...fields });
  },
});

/**
 * Edits one of the signed-in user's transfers (US3.6). The balances of every
 * account involved, old and new, are recalculated; if one would go below 0,
 * nothing is saved.
 */
export const update = mutation({
  args: {
    transferId: v.id("transfers"),
    ...transferFields,
  },
  handler: async (ctx, { transferId, ...args }) => {
    const userId = await requireAuthUserId(ctx);
    const previous = await requireOwnedDocument(
      ctx,
      userId,
      transferId,
      NOT_FOUND_MESSAGE,
    );
    const fields = await validateTransferFields(ctx, userId, args);

    const deltas = new Map<Id<"assets">, number>();
    addTransferDeltas(deltas, previous, -1);
    addTransferDeltas(deltas, fields, 1);
    await applyAccountDeltas(ctx, userId, deltas);

    await ctx.db.patch(transferId, fields);
  },
});

/**
 * Deletes one of the signed-in user's transfers (US3.6): the origin gets the
 * amount back and the destination loses it. If the destination no longer has
 * enough balance, nothing is deleted.
 */
export const remove = mutation({
  args: { transferId: v.id("transfers") },
  handler: async (ctx, { transferId }) => {
    const userId = await requireAuthUserId(ctx);
    const transfer = await requireOwnedDocument(
      ctx,
      userId,
      transferId,
      NOT_FOUND_MESSAGE,
    );

    const deltas = new Map<Id<"assets">, number>();
    addTransferDeltas(deltas, transfer, -1);
    await applyAccountDeltas(ctx, userId, deltas);

    await ctx.db.delete(transferId);
  },
});

/**
 * Transfers of the signed-in user, newest first, for the history (US3.6).
 * Optional filters: date range (`from`/`to`, ms, inclusive) and account; with
 * `accountId` a transfer appears whether that account is the origin or the
 * destination. Each row carries both account names for «{origen} → {destí}»
 * (null if the account was deleted).
 */
export const list = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    accountId: v.optional(v.id("assets")),
  },
  handler: async (ctx, { from, to, accountId }) => {
    const userId = await requireAuthUserId(ctx);
    assertValidDateRange(from, to);

    let transfers: Doc<"transfers">[];
    if (accountId === undefined) {
      transfers = await ctx.db
        .query("transfers")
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
    } else {
      await requireOwnedAccount(ctx, userId, accountId);
      const inRange = (transfer: Doc<"transfers">) =>
        (from === undefined || transfer.date >= from) &&
        (to === undefined || transfer.date <= to);
      const outgoing = await ctx.db
        .query("transfers")
        .withIndex("by_from_account_and_date", (q) => q.eq("fromAccountId", accountId))
        .collect();
      const incoming = await ctx.db
        .query("transfers")
        .withIndex("by_to_account_and_date", (q) => q.eq("toAccountId", accountId))
        .collect();
      transfers = [...outgoing, ...incoming]
        .filter(inRange)
        .sort((a, b) => b.date - a.date);
    }

    const names = new Map<Id<"assets">, string | null>();
    const nameOf = async (id: Id<"assets">) => {
      if (!names.has(id)) {
        names.set(id, (await ctx.db.get(id))?.name ?? null);
      }
      return names.get(id) ?? null;
    };

    return await Promise.all(
      transfers.map(async (transfer) => ({
        ...transfer,
        fromAccountName: await nameOf(transfer.fromAccountId),
        toAccountName: await nameOf(transfer.toAccountId),
      })),
    );
  },
});

/**
 * One of the signed-in user's transfers, to fill the edit form (US3.6).
 * Returns null when the id is malformed, missing or another user's.
 */
export const get = query({
  args: { transferId: v.string() },
  handler: async (ctx, { transferId }) => {
    const userId = await requireAuthUserId(ctx);
    const id = ctx.db.normalizeId("transfers", transferId);
    if (id === null) {
      return null;
    }
    const transfer = await ctx.db.get(id);
    if (transfer === null || transfer.userId !== userId) {
      return null;
    }
    return transfer;
  },
});
