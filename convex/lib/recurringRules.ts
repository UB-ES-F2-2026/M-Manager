import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { RecurrenceInput } from "./recurrenceFrequencies";
import { assertValidRecurrenceInput } from "./recurrenceFrequencies";

type DbCtx = QueryCtx | MutationCtx;

type TransactionSnapshot = {
  type: "expense" | "income";
  amountCents: number;
  category: Doc<"transactions">["category"];
  concept: string;
  accountId?: Id<"assets">;
};

/** Loads the recurrence rule linked to a source transaction, if any. */
export async function findRuleBySourceTransaction(
  ctx: DbCtx,
  sourceTransactionId: Id<"transactions">,
): Promise<Doc<"recurringTransactions"> | null> {
  return await ctx.db
    .query("recurringTransactions")
    .withIndex("by_source_transaction", (q) =>
      q.eq("sourceTransactionId", sourceTransactionId),
    )
    .unique();
}

/**
 * Creates or updates the rule for `sourceTransactionId` from the transaction form.
 * - New rule: copies the payment data of the transaction (type, amount, category,
 *   concept, account) and sets `lastMaterializedAt` so the cron does not recreate
 *   the same day as the form save (US2.5 AC3 / US3.5).
 * - Existing rule: only updates frequency, day and month. The payment data is
 *   edited from «Editar el recurrent» and only affects future movements (US2.6),
 *   so saving the source transaction must not overwrite it.
 * Also links the source transaction to the rule (`recurringId`), because the
 * original movement counts as recurring too (US2.6). Linking on every save
 * also covers rules created before US2.6.
 */
export async function upsertRuleForTransaction(
  ctx: MutationCtx,
  args: {
    userId: Id<"users">;
    sourceTransactionId: Id<"transactions">;
    snapshot: TransactionSnapshot;
    recurrence: RecurrenceInput;
    /** Date of the source transaction (ms); used as initial lastMaterializedAt. */
    sourceDateMs: number;
  },
): Promise<Id<"recurringTransactions">> {
  const recurrence = assertValidRecurrenceInput(args.recurrence);
  const existing = await findRuleBySourceTransaction(
    ctx,
    args.sourceTransactionId,
  );

  // The only fields the form may change on an existing rule (US2.6).
  const recurrenceFields = {
    frequency: recurrence.frequency,
    dayOfMonth: recurrence.dayOfMonth,
    monthOfYear: recurrence.monthOfYear,
  };

  let ruleId: Id<"recurringTransactions">;
  if (existing === null) {
    ruleId = await ctx.db.insert("recurringTransactions", {
      userId: args.userId,
      sourceTransactionId: args.sourceTransactionId,
      type: args.snapshot.type,
      amountCents: args.snapshot.amountCents,
      category: args.snapshot.category,
      concept: args.snapshot.concept,
      accountId: args.snapshot.accountId,
      ...recurrenceFields,
      lastMaterializedAt: args.sourceDateMs,
    });
  } else {
    await ctx.db.patch(existing._id, recurrenceFields);
    ruleId = existing._id;
  }

  await ctx.db.patch(args.sourceTransactionId, { recurringId: ruleId });
  return ruleId;
}

/**
 * Deletes the rule for this source transaction, if it exists (US2.5 AC1: switch off),
 * and unlinks the source transaction. Movements the rule already generated keep
 * their `recurringId`: the history stays as it was (US2.6).
 */
export async function deleteRuleForSourceTransaction(
  ctx: MutationCtx,
  sourceTransactionId: Id<"transactions">,
): Promise<void> {
  const existing = await findRuleBySourceTransaction(ctx, sourceTransactionId);
  if (existing !== null) {
    await ctx.db.delete(existing._id);
    await ctx.db.patch(existing.sourceTransactionId, { recurringId: undefined });
  }
}
