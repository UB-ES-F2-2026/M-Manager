import type { RecurrenceFrequency } from "../../../convex/lib/recurrenceFrequencies";
import type { RecurrenceStatus } from "../../../convex/lib/recurringStatus";
import { FREQUENCY_LABELS } from "./recurrenceFields";

/** Catalan label of each state of a recurring payment (US2.6). */
export const STATUS_LABELS: Record<RecurrenceStatus, string> = {
  active: "Actiu",
  paused: "Pausat",
  finished: "Finalitzat",
};

/** Section titles of «Moviments recurrents», one per state (US2.6). */
export const STATUS_GROUP_TITLES: Record<RecurrenceStatus, string> = {
  active: "Actius",
  paused: "Pausats",
  finished: "Finalitzats",
};

/** Note shown under the state on «Editar el recurrent» (US2.6). */
export const STATUS_NOTES: Record<RecurrenceStatus, string> = {
  active: "Els canvis només afecten els moviments que es generin a partir d'ara.",
  paused:
    "Mentre està pausat no genera moviments. En reprendre'l, no es generen els dies que ha estat pausat.",
  finished: "Aquest recurrent està finalitzat: ja no genera moviments i no es pot editar.",
};

const DAY_AND_MONTH = new Intl.DateTimeFormat("ca-ES", { day: "numeric", month: "long" });

/**
 * When a recurring payment is charged: «Mensual, dia 24» or «Anual, 15 de març».
 * Yearly rules use `monthOfYear` (1–12); the year in the Date is irrelevant.
 */
export function recurrenceSummary(rule: {
  frequency: RecurrenceFrequency;
  dayOfMonth: number;
  monthOfYear: number;
}): string {
  const label = FREQUENCY_LABELS[rule.frequency];
  if (rule.frequency === "yearly") {
    return `${label}, ${DAY_AND_MONTH.format(new Date(2026, rule.monthOfYear - 1, rule.dayOfMonth))}`;
  }
  return `${label}, dia ${rule.dayOfMonth}`;
}
