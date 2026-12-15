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
 * Percentage for the bar of a debt: a paid-off debt is always at 100 %, also
 * when it was paid off by editing its amount to 0, without any payment.
 */
export function debtBarPercent(debt: DebtAmounts & { paidOffAt?: number }): number {
  return debt.paidOffAt === undefined ? debtPaidPercent(debt) : 100;
}

const PAID_OFF_DATE = new Intl.DateTimeFormat("ca-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** «11 de des. 2026»: the day a debt was paid off, for «Liquidat el {data}» (US3.4). */
export function formatPaidOffDate(paidOffAt: number): string {
  return PAID_OFF_DATE.format(paidOffAt);
}

/**
 * What has been paid of a debt: the sum of its payments
 * (`debtPayments.listForDebt`), for the debt's edit screen (US3.4).
 * `netWorth.getDebt` does not return `paidCents` (`list` does); if the backend
 * adds it, the edit screen can read it from there instead.
 */
export function sumPaidCents(payments: readonly { amountCents: number }[]): number {
  return payments.reduce((total, payment) => total + payment.amountCents, 0);
}
