import { debtBarPercent, type DebtAmounts } from "../debtProgress";

type DebtProgressBarProps = DebtAmounts & {
  /** Debt concept, to name the bar for screen readers. */
  concept: string;
  /** Hides «X % pagat» when the percentage is already shown next to the bar. */
  hideLabel?: boolean;
  /** When the debt was paid off: the bar is then full. */
  paidOffAt?: number;
};

/**
 * How much of a debt has been paid (US3.4): same track as the budget bars,
 * filled in green as payments lower what is pending, and «X % pagat».
 */
export default function DebtProgressBar({
  concept,
  amountCents,
  paidCents,
  hideLabel = false,
  paidOffAt,
}: DebtProgressBarProps) {
  const percent = debtBarPercent({ amountCents, paidCents, paidOffAt });

  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={`Pagat de ${concept}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent} % pagat`}
        className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className="h-2 rounded-full bg-success transition-all duration-300 ease-out"
          // Dynamic width is the one case where the README allows `style`.
          style={{ width: `${percent}%` }}
        />
      </div>
      {!hideLabel && <span className="shrink-0 text-xs text-slate-500">{percent} % pagat</span>}
    </div>
  );
}
