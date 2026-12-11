import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { assertValidAmountCents, assertValidConcept } from "../../../../convex/lib/validation";
import { formatMoney, parseMoney } from "../../../lib/money";
import {
  INVALID_AMOUNT_FORMAT_MESSAGE,
  INVALID_DATE_MESSAGE,
  parseDateInput,
  REQUIRED_FIELD_MESSAGE,
  toDateInputValue,
  type FormAlertMessage,
} from "../../transactions/hooks/useTransactionForm";

export const MISSING_ACCOUNT_MESSAGE = "Tria un compte.";
export const SAME_ACCOUNT_MESSAGE = "El compte d'origen i el de destí han de ser diferents.";

/** Shown when the backend fails for a reason that is not tied to one field. */
export const TRANSFER_SAVE_ERROR_ALERT: FormAlertMessage = {
  title: "No s'ha pogut desar la transferència",
  description: "Torna-ho a provar d'aquí a una estona.",
};

/** «No hi ha prou saldo a {compte} (X €).» (US3.6 · AC2). */
export function insufficientBalanceMessage(accountName: string, balanceCents: number): string {
  return `No hi ha prou saldo a ${accountName} (${formatMoney(balanceCents)}).`;
}

/** Raw form values, as the user types them. */
export type TransferFields = {
  fromAccountId: Id<"assets"> | "";
  toAccountId: Id<"assets"> | "";
  /** Euros as typed, e.g. "200,00". */
  amount: string;
  /** Day from the date input, "YYYY-MM-DD". */
  date: string;
  /** Optional: empty becomes «Transferència» in the backend. */
  concept: string;
};

export type TransferFieldErrors = Partial<Record<keyof TransferFields, string>>;

/** Arguments of `api.transfers.create`. */
export type CreateTransferArgs = {
  fromAccountId: Id<"assets">;
  toAccountId: Id<"assets">;
  amountCents: number;
  date: number;
  concept?: string;
};

export type TransferErrors = {
  fieldErrors: TransferFieldErrors;
  alert?: FormAlertMessage;
};

/** Empty form: no accounts chosen yet, dated today, no concept. */
export function emptyTransferFields(nowMs: number): TransferFields {
  return { fromAccountId: "", toAccountId: "", amount: "", date: toDateInputValue(nowMs), concept: "" };
}

function isCodedError(data: unknown): data is { code: string; message: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    "code" in data &&
    typeof data.code === "string" &&
    "message" in data &&
    typeof data.message === "string"
  );
}

/** Message of a backend validator's ConvexError, or null when the value is valid. */
function backendMessage(check: () => void): string | null {
  try {
    check();
    return null;
  } catch (error) {
    if (error instanceof ConvexError && isCodedError(error.data)) {
      return error.data.message;
    }
    throw error;
  }
}

/**
 * Checks every field with the same rules as `transfers.create` and builds its
 * arguments; `args` is null while there is any error. With the accounts'
 * balances it also warns before saving when the origin does not have enough
 * money (the backend checks it again).
 */
export function parseTransferFields(
  fields: TransferFields,
  nowMs: number,
  accounts: readonly Doc<"assets">[] = [],
): { args: CreateTransferArgs | null; errors: TransferFieldErrors } {
  const errors: TransferFieldErrors = {};

  if (fields.fromAccountId === "") {
    errors.fromAccountId = MISSING_ACCOUNT_MESSAGE;
  }
  if (fields.toAccountId === "") {
    errors.toAccountId = MISSING_ACCOUNT_MESSAGE;
  } else if (fields.toAccountId === fields.fromAccountId) {
    errors.toAccountId = SAME_ACCOUNT_MESSAGE;
  }

  const amountCents = fields.amount.trim() === "" ? null : parseMoney(fields.amount);
  if (fields.amount.trim() === "") {
    errors.amount = REQUIRED_FIELD_MESSAGE;
  } else if (amountCents === null) {
    errors.amount = INVALID_AMOUNT_FORMAT_MESSAGE;
  } else {
    const message = backendMessage(() => assertValidAmountCents(amountCents));
    if (message) {
      errors.amount = message;
    }
  }

  const origin = accounts.find((account) => account._id === fields.fromAccountId);
  if (!errors.amount && amountCents !== null && origin && amountCents > origin.amountCents) {
    errors.amount = insufficientBalanceMessage(origin.name, origin.amountCents);
  }

  const date = fields.date === "" ? null : parseDateInput(fields.date, nowMs);
  if (fields.date === "") {
    errors.date = REQUIRED_FIELD_MESSAGE;
  } else if (date === null) {
    errors.date = INVALID_DATE_MESSAGE;
  }

  const concept = fields.concept.trim();
  if (concept !== "") {
    const message = backendMessage(() => assertValidConcept(concept));
    if (message) {
      errors.concept = message;
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    fields.fromAccountId === "" ||
    fields.toAccountId === "" ||
    amountCents === null ||
    date === null
  ) {
    return { args: null, errors };
  }

  return {
    args: {
      fromAccountId: fields.fromAccountId,
      toAccountId: fields.toAccountId,
      amountCents,
      date,
      ...(concept === "" ? {} : { concept }),
    },
    errors,
  };
}

function isInsufficientBalanceError(
  data: unknown,
): data is { code: "INSUFFICIENT_BALANCE"; accountName: string; balanceCents: number } {
  return (
    typeof data === "object" &&
    data !== null &&
    "code" in data &&
    data.code === "INSUFFICIENT_BALANCE" &&
    "accountName" in data &&
    typeof data.accountName === "string" &&
    "balanceCents" in data &&
    typeof data.balanceCents === "number"
  );
}

const FIELD_BY_ERROR_CODE: Record<string, keyof TransferFields> = {
  SAME_ACCOUNT: "toAccountId",
  INVALID_ACCOUNT: "fromAccountId",
  INVALID_AMOUNT: "amount",
  INVALID_DATE: "date",
  INVALID_CONCEPT: "concept",
};

/** Turns an error from `api.transfers.create` into messages for the form. */
export function getTransferErrors(error: unknown): TransferErrors {
  if (error instanceof ConvexError) {
    if (isInsufficientBalanceError(error.data)) {
      return {
        fieldErrors: {
          amount: insufficientBalanceMessage(error.data.accountName, error.data.balanceCents),
        },
      };
    }
    if (isCodedError(error.data)) {
      const field = FIELD_BY_ERROR_CODE[error.data.code];
      if (field) {
        return { fieldErrors: { [field]: error.data.message } };
      }
    }
  }
  return { fieldErrors: {}, alert: TRANSFER_SAVE_ERROR_ALERT };
}

/**
 * Form state and submit logic for the new transfer screen (US3.6).
 * `accounts` are the user's bank accounts and cash, with their balances.
 */
export function useTransferForm(accounts: readonly Doc<"assets">[]) {
  const createTransfer = useMutation(api.transfers.create);
  const navigate = useNavigate();
  const [fields, setFields] = useState<TransferFields>(() => emptyTransferFields(Date.now()));
  const [errors, setErrors] = useState<TransferErrors>({ fieldErrors: {} });
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setField<K extends keyof TransferFields>(name: K, value: TransferFields[K]) {
    setFields((current) => ({ ...current, [name]: value }));
    // Clear the field's error as soon as the user starts fixing it. Changing an
    // account can fix the «same account» and the balance errors too.
    setErrors((current) => ({
      ...current,
      fieldErrors: {
        ...current.fieldErrors,
        [name]: undefined,
        ...(name === "fromAccountId" ? { toAccountId: undefined, amount: undefined } : {}),
        ...(name === "toAccountId" ? { fromAccountId: undefined } : {}),
      },
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const { args, errors: fieldErrors } = parseTransferFields(fields, Date.now(), accounts);
    setErrors({ fieldErrors });
    if (!args) {
      return;
    }

    setIsSubmitting(true);
    try {
      await createTransfer(args);
      navigate("/", { replace: true });
    } catch (error) {
      setErrors(getTransferErrors(error));
      setIsSubmitting(false);
    }
  }

  return { fields, errors, isSubmitting, setField, handleSubmit };
}
