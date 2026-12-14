import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { applyAccountDeltas, requireOwnedAccount } from "./lib/accountBalance";
import { requireAuthUserId } from "./lib/auth";
import { requireOwnedDocument } from "./lib/ownership";
import { assertValidAmountCents, assertValidDate } from "./lib/validation";

/** Errors of a debt payment, besides NOT_FOUND, INVALID_AMOUNT and INVALID_DATE. */
type DebtPaymentErrorCode =
  | "INVALID_ACCOUNT"
  | "DEBT_PAID_OFF"
  | "AMOUNT_EXCEEDS_DEBT"
  | "INSUFFICIENT_BALANCE"
  | "ACCOUNT_CLOSED";

/**
 * Throws a debt payment error. `extra` carries the numbers the UI needs to
 * finish the message with `formatMoney` (US3.4 AC3), e.g. «(700,00 €)».
 */
function throwDebtPaymentError(
  code: DebtPaymentErrorCode,
  message: string,
  extra: Record<string, string | number> = {},
): never {
  throw new ConvexError({ code, message, ...extra });
}

/**
 * Pays part or all of an owned debt from an owned bank account or cash (US3.4).
 *
 * Accounting rule: the amount is subtracted from the debt's pending amount and
 * from the account's balance at the same time, so net worth does not change
 * and liquidity goes down by the amount paid (AC1). When the pending amount
 * reaches 0 the debt is paid off: `paidOffAt` is the payment date (AC4).
 *
 * It is not a movement: nothing is written to `transactions`, so it does not
 * count in «Estalvi del mes» nor in budgets.
 *
 * Every check runs before any write. A Convex mutation is a transaction, so
 * if a check fails nothing is saved (AC3). The amount cannot exceed what is
 * pending (`AMOUNT_EXCEEDS_DEBT` + `pendingCents`) nor the account's balance
 * (`INSUFFICIENT_BALANCE` + `balanceCents` + `accountName`); paying the whole
 * balance is allowed and leaves the account at 0. A closed account cannot be
 * charged (`ACCOUNT_CLOSED`, #255).
 *
 * Returns the id of the new payment.
 */
export const record = mutation({
  args: {
    debtId: v.id("debts"),
    accountId: v.id("assets"),
    amountCents: v.number(),
    /** Payment date chosen by the user, in ms. */
    date: v.number(),
  },
  handler: async (ctx, { debtId, accountId, amountCents, date }) => {
    const userId = await requireAuthUserId(ctx);
    const debt = await requireOwnedDocument(
      ctx,
      userId,
      debtId,
      "No s'ha trobat aquest deute.",
    );
    await requireOwnedAccount(ctx, userId, accountId);

    if (debt.paidOffAt !== undefined) {
      throwDebtPaymentError("DEBT_PAID_OFF", "Aquest deute ja està liquidat.");
    }
    assertValidAmountCents(amountCents);
    assertValidDate(date);
    if (amountCents > debt.amountCents) {
      throwDebtPaymentError(
        "AMOUNT_EXCEEDS_DEBT",
        "L'import supera el que queda per pagar.",
        { pendingCents: debt.amountCents },
      );
    }

    const pendingCents = debt.amountCents - amountCents;

    await applyAccountDeltas(ctx, userId, new Map([[accountId, -amountCents]]));

    const paymentId = await ctx.db.insert("debtPayments", {
      userId,
      debtId,
      accountId,
      amountCents,
      date,
    });
    await ctx.db.patch(debtId, {
      amountCents: pendingCents,
      ...(pendingCents === 0 ? { paidOffAt: date } : {}),
    });

    return paymentId;
  },
});

/**
 * Payments of one of the caller's debts, newest first, for the history on the
 * debt's edit screen (US3.4): «{data} · {import} · {compte}». Each payment
 * carries the name of the account it came from (`accountName`, null if that
 * account was deleted).
 *
 * Takes the id as a string because it comes from the URL, like
 * `netWorth.getDebt`, so the screen can ask for both at once. Returns null
 * when the id is malformed or the debt is missing or another user's, so the
 * screen does not break if the debt is deleted while it is open.
 */
export const listForDebt = query({
  args: { debtId: v.string() },
  handler: async (ctx, { debtId }) => {
    const userId = await requireAuthUserId(ctx);
    const id = ctx.db.normalizeId("debts", debtId);
    if (id === null) {
      return null;
    }
    const debt = await ctx.db.get(id);
    if (debt === null || debt.userId !== userId) {
      return null;
    }

    const payments = await ctx.db
      .query("debtPayments")
      .withIndex("by_debt_and_date", (q) => q.eq("debtId", id))
      .order("desc")
      .collect();

    // A debt is usually paid from one or two accounts: read each name once.
    const accountNames = new Map<string, string | null>();
    for (const payment of payments) {
      if (!accountNames.has(payment.accountId)) {
        const account = await ctx.db.get(payment.accountId);
        accountNames.set(payment.accountId, account?.name ?? null);
      }
    }

    return payments.map((payment) => ({
      _id: payment._id,
      date: payment.date,
      amountCents: payment.amountCents,
      accountId: payment.accountId,
      accountName: accountNames.get(payment.accountId) ?? null,
    }));
  },
});
