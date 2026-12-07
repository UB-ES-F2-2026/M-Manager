import { useId } from "react";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import { useGroupExit, type GroupExitAction } from "../hooks/useGroupExit";

const TEXTS = {
  close: {
    button: "Tancar el grup",
    question: "Vols tancar el grup?",
    description:
      "Ningú hi podrà afegir despeses ni unir-s'hi. L'historial es podrà continuar consultant. Aquesta acció no es pot desfer.",
    confirm: "Tancar",
  },
  leave: {
    button: "Sortir del grup",
    question: "Vols sortir del grup?",
    description: "Deixaràs de veure el grup. Les despeses que hi has afegit es conservaran.",
    confirm: "Sortir",
  },
} as const;

type GroupExitButtonProps = {
  groupId: string;
  action: GroupExitAction;
  /** True while there is money pending or the balances load. */
  disabled: boolean;
  /** Why it is disabled, shown under the button. */
  reason: string | null;
  onDone: () => void;
};

/** «Tancar el grup» (Admin) or «Sortir del grup» (other members), with confirmation (US4.4). */
export default function GroupExitButton({
  groupId,
  action,
  disabled,
  reason,
  onDone,
}: GroupExitButtonProps) {
  const reasonId = useId();
  const { isConfirming, isExiting, error, requestExit, cancelExit, confirmExit } = useGroupExit(
    groupId,
    action,
    onDone,
  );
  const texts = TEXTS[action];

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={requestExit}
        disabled={disabled}
        aria-describedby={reason === null ? undefined : reasonId}
        className="w-full rounded-lg border border-danger px-4 py-3 text-sm font-semibold text-danger disabled:cursor-not-allowed disabled:opacity-60"
      >
        {texts.button}
      </button>
      {reason !== null && (
        <p id={reasonId} className="text-center text-sm text-slate-500">
          {reason}
        </p>
      )}
      <ConfirmDialog
        open={isConfirming}
        title={texts.question}
        description={texts.description}
        confirmLabel={texts.confirm}
        loading={isExiting}
        error={error}
        onConfirm={confirmExit}
        onCancel={cancelExit}
      />
    </div>
  );
}
