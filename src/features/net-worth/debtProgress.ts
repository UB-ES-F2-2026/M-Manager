/** What the debt rows need from `netWorth.list` / `netWorth.listPaidOff` (US3.4). */
export type DebtAmounts = {
  /** What is still pending, in cents. */
  amountCents: number;
  /** Sum of the debt's payments so far, in cents. */
  paidCents: number;
};

/**
 * The debt's initial amount. It is not stored: it is what has been paid plus
 * what is still pending (see `withPaidCents` in convex/netWorth.ts).
 */
export function debtTotalCents({ amountCents, paidCents }: DebtAmounts): number {
  return amountCents + paidCents;
}

/**
 * Whole percentage already paid, rounded down so a debt only shows «100 %»
 * once nothing is pending. 0 when the debt has no amount at all.
 */
export function debtPaidPercent(debt: DebtAmounts): number {
  const total = debtTotalCents(debt);
  if (total <= 0) {
    return 0;
  }
  return Math.floor((debt.paidCents * 100) / total);
}

/**
 * What has been paid of a debt: the sum of its payments
 * (`debtPayments.listForDebt`), for the debt's edit screen (US3.4).
 */
export function sumPaidCents(payments: readonly { amountCents: number }[]): number {
  return payments.reduce((total, payment) => total + payment.amountCents, 0);
}
