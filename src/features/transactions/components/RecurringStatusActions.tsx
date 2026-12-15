import type { Id } from "../../../../convex/_generated/dataModel";
import type { RecurrenceStatus } from "../../../../convex/lib/recurringStatus";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import { useRecurringActions } from "../hooks/useRecurringActions";

type RecurringStatusActionsProps = {
  recurringId: Id<"recurringTransactions">;
  concept: string;
  /** Active or paused: a finished payment has no actions. */
  status: Exclude<RecurrenceStatus, "finished">;
};

/**
 * «Pausar» / «Reprendre» and «Finalitzar el recurrent» (US2.6).
 * Finishing asks for confirmation because it cannot be undone.
 */
export default function RecurringStatusActions({
  recurringId,
  concept,
  status,
}: RecurringStatusActionsProps) {
  const {
    pending,
    error,
    isConfirmingFinish,
    pause,
    resume,
    requestFinish,
    cancelFinish,
    confirmFinish,
  } = useRecurringActions(recurringId);
  const isPaused = status === "paused";
  const isBusy = pending !== null;

  return (
    <div className="flex flex-col gap-3">
      {error && !isConfirmingFinish && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={isPaused ? resume : pause}
        disabled={isBusy}
        aria-busy={pending === "pause" || pending === "resume"}
        className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-primary disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPaused ? "Reprendre" : "Pausar"}
      </button>
      <button
        type="button"
        onClick={requestFinish}
        disabled={isBusy}
        className="w-full rounded-lg border border-danger px-4 py-3 text-sm font-semibold text-danger disabled:cursor-not-allowed disabled:opacity-60"
      >
        Finalitzar el recurrent
      </button>
      <ConfirmDialog
        open={isConfirmingFinish}
        title="Vols finalitzar aquest recurrent?"
        description={`${concept} deixarà de generar moviments. Els que ja s'han generat es conserven. Aquesta acció no es pot desfer.`}
        confirmLabel={pending === "finish" ? "Finalitzant…" : "Finalitzar"}
        loading={pending === "finish"}
        error={error}
        onConfirm={confirmFinish}
        onCancel={cancelFinish}
      />
    </div>
  );
}
