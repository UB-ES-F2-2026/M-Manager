import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { isCodedError } from "./useTransactionForm";

export const ACTION_ERROR_MESSAGE = "No s'ha pogut fer aquesta acció. Torna-ho a provar.";

/** State changes of a recurring payment (US2.6). */
export type RecurringAction = "pause" | "resume" | "finish";

type RunAction = (args: { recurringId: Id<"recurringTransactions"> }) => Promise<unknown>;

/**
 * Runs one state change. Returns null on success or the message to show:
 * the backend's own text for known errors (not found, action not valid in this
 * state) and a generic one otherwise.
 */
export async function attemptRecurringAction(
  run: RunAction,
  recurringId: Id<"recurringTransactions">,
): Promise<string | null> {
  try {
    await run({ recurringId });
    return null;
  } catch (error) {
    if (error instanceof ConvexError && isCodedError(error.data)) {
      return error.data.message;
    }
    return ACTION_ERROR_MESSAGE;
  }
}

/**
 * Pause, resume and finish for «Editar el recurrent» (US2.6).
 * Finishing cannot be undone, so it goes through a confirmation first.
 * The page updates on its own: `recurring.get` returns the new status.
 */
export function useRecurringActions(recurringId: Id<"recurringTransactions">) {
  const mutations: Record<RecurringAction, RunAction> = {
    pause: useMutation(api.recurring.pause),
    resume: useMutation(api.recurring.resume),
    finish: useMutation(api.recurring.finish),
  };
  const [pending, setPending] = useState<RecurringAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isConfirmingFinish, setIsConfirmingFinish] = useState(false);

  async function run(action: RecurringAction): Promise<boolean> {
    setPending(action);
    setError(null);
    const message = await attemptRecurringAction(mutations[action], recurringId);
    setPending(null);
    setError(message);
    return message === null;
  }

  function requestFinish() {
    setError(null);
    setIsConfirmingFinish(true);
  }

  function cancelFinish() {
    setIsConfirmingFinish(false);
  }

  async function confirmFinish() {
    if (await run("finish")) {
      setIsConfirmingFinish(false);
    }
  }

  return {
    pending,
    error,
    isConfirmingFinish,
    pause: () => run("pause"),
    resume: () => run("resume"),
    requestFinish,
    cancelFinish,
    confirmFinish,
  };
}
