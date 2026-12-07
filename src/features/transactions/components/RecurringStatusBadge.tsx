import type { RecurrenceStatus } from "../../../../convex/lib/recurringStatus";
import { STATUS_LABELS } from "../recurringStatusTexts";

const STATUS_CLASSES: Record<RecurrenceStatus, string> = {
  active: "bg-green-50 text-success",
  paused: "bg-slate-100 text-slate-600",
  finished: "bg-slate-100 text-slate-500",
};

/** «Actiu», «Pausat» or «Finalitzat» pill of a recurring payment (US2.6). */
export default function RecurringStatusBadge({ status }: { status: RecurrenceStatus }) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_CLASSES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
