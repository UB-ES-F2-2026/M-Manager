import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { useState, type FormEvent } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  DAY_OF_MONTH_MESSAGE,
  type RecurrenceFrequency,
  type RecurrenceInput,
} from "../../../../convex/lib/recurrenceFrequencies";
import {
  TRANSACTION_CATEGORIES,
  type TransactionCategory,
} from "../../../../convex/lib/transactionCategories";
import { assertValidAmountCents, assertValidConcept } from "../../../../convex/lib/validation";
import { NO_ACCOUNT, type AccountChoice, type AccountOption } from "../../../lib/accountOptions";
import { parseMoney, toAmountInputValue } from "../../../lib/money";
import { parseDayOfMonth } from "../recurrenceFields";
import {
  backendMessage,
  INVALID_AMOUNT_FORMAT_MESSAGE,
  isCodedError,
  MISSING_CATEGORY_MESSAGE,
  REQUIRED_FIELD_MESSAGE,
  type FormAlertMessage,
} from "./useTransactionForm";

/** A recurring payment as `api.recurring.get` returns it (status already resolved). */
export type RecurringRule = NonNullable<FunctionReturnType<typeof api.recurring.get>>;

/** Raw values of «Editar el recurrent» (US2.6), as the user types them. */
export type RecurringFields = {
  /** Euros as typed, e.g. "12,99". */
  amount: string;
  category: TransactionCategory | "";
  concept: string;
  /** «Compte» dropdown (US3.5): the account, or "" for «Sense compte». */
  accountId: AccountChoice;
  frequency: RecurrenceFrequency;
  /** Payment day as typed, "1"–"28". */
  dayOfMonth: string;
};

type ValidatedField = "amount" | "category" | "concept" | "accountId" | "dayOfMonth";

export type RecurringFieldErrors = Partial<Record<ValidatedField, string>>;

export type RecurringErrors = {
  fieldErrors: RecurringFieldErrors;
  alert?: FormAlertMessage;
};

/** Arguments of `api.recurring.update`. */
export type UpdateRecurringArgs = {
  recurringId: Id<"recurringTransactions">;
  amountCents: number;
  category: TransactionCategory;
  concept: string;
  /** Account its movements use (US3.5). Missing means «Sense compte». */
  accountId?: Id<"assets">;
  recurrence: RecurrenceInput;
};

export const RECURRING_NOT_FOUND_ALERT: FormAlertMessage = {
  title: "No s'ha trobat aquest recurrent",
  description: "Potser s'ha eliminat o l'enllaç no és correcte.",
};

/** The rule changed state meanwhile (e.g. finished from another device). */
export const RECURRING_INVALID_ACTION_ALERT: FormAlertMessage = {
  title: "Aquesta acció no és vàlida",
  description: "Potser el recurrent ha canviat d'estat. Torna a carregar la pàgina.",
};

export const RECURRING_SAVE_ERROR_ALERT: FormAlertMessage = {
  title: "No s'ha pogut desar el recurrent",
  description: "Torna-ho a provar d'aquí a una estona.",
};

/**
 * Form values of a stored recurring payment, so the form starts filled in.
 * If its account is not one of `accounts` (it was deleted), the form starts
 * with «Sense compte», which is what the dropdown can show.
 */
export function ruleToFields(
  rule: RecurringRule,
  accounts: readonly AccountOption[],
): RecurringFields {
  const account = accounts.find((option) => option.id === rule.accountId);
  return {
    amount: toAmountInputValue(rule.amountCents),
    category: rule.category,
    concept: rule.concept,
    accountId: account?.id ?? NO_ACCOUNT,
    frequency: rule.frequency,
    dayOfMonth: String(rule.dayOfMonth),
  };
}

function isTransactionCategory(value: string): value is TransactionCategory {
  return (TRANSACTION_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Checks every field with the same rules as the backend and builds the
 * arguments of `api.recurring.update`; `args` is null while there is any error.
 * The month of yearly rules is not editable (US2.6), so it keeps the saved one.
 * «Sense compte» sends no `accountId`, which removes the saved one.
 */
export function parseRecurringFields(
  fields: RecurringFields,
  rule: Pick<RecurringRule, "_id" | "monthOfYear">,
): { args: UpdateRecurringArgs | null; errors: RecurringFieldErrors } {
  const errors: RecurringFieldErrors = {};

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

  const category = isTransactionCategory(fields.category) ? fields.category : null;
  if (category === null) {
    errors.category = MISSING_CATEGORY_MESSAGE;
  }

  const concept = fields.concept.trim();
  if (concept === "") {
    errors.concept = REQUIRED_FIELD_MESSAGE;
  } else {
    const message = backendMessage(() => assertValidConcept(concept));
    if (message) {
      errors.concept = message;
    }
  }

  const dayOfMonth = parseDayOfMonth(fields.dayOfMonth);
  if (dayOfMonth === null) {
    errors.dayOfMonth = DAY_OF_MONTH_MESSAGE;
  }

  if (
    Object.keys(errors).length > 0 ||
    amountCents === null ||
    category === null ||
    dayOfMonth === null
  ) {
    return { args: null, errors };
  }

  return {
    args: {
      recurringId: rule._id,
      amountCents,
      category,
      concept,
      ...(fields.accountId === NO_ACCOUNT ? {} : { accountId: fields.accountId }),
      recurrence: { frequency: fields.frequency, dayOfMonth, monthOfYear: rule.monthOfYear },
    },
    errors,
  };
}

const FIELD_BY_ERROR_CODE: Record<string, ValidatedField> = {
  INVALID_AMOUNT: "amount",
  INVALID_CONCEPT: "concept",
  INVALID_ACCOUNT: "accountId",
  ACCOUNT_CLOSED: "accountId",
  INVALID_DAY_OF_MONTH: "dayOfMonth",
};

/** Turns an error from `api.recurring.update` into messages for the form. */
export function getRecurringErrors(error: unknown): RecurringErrors {
  if (error instanceof ConvexError && isCodedError(error.data)) {
    if (error.data.code === "NOT_FOUND") {
      return { fieldErrors: {}, alert: RECURRING_NOT_FOUND_ALERT };
    }
    if (error.data.code === "INVALID_ACTION") {
      return { fieldErrors: {}, alert: RECURRING_INVALID_ACTION_ALERT };
    }
    const field = FIELD_BY_ERROR_CODE[error.data.code];
    if (field) {
      return { fieldErrors: { [field]: error.data.message } };
    }
  }
  return { fieldErrors: {}, alert: RECURRING_SAVE_ERROR_ALERT };
}

/**
 * Form state and submit logic of «Editar el recurrent» (US2.6).
 * Only the rule changes: movements already generated stay as they are.
 * `accounts` are the choices of «Compte» (`selectAccountOptions`).
 */
export function useRecurringForm(
  rule: RecurringRule,
  accounts: readonly AccountOption[],
  onSaved: () => void,
) {
  const updateRecurring = useMutation(api.recurring.update);
  const [fields, setFields] = useState<RecurringFields>(() =>
    ruleToFields(rule, accounts),
  );
  const [errors, setErrors] = useState<RecurringErrors>({ fieldErrors: {} });
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setField<K extends keyof RecurringFields>(name: K, value: RecurringFields[K]) {
    setFields((current) => ({ ...current, [name]: value }));
    // Clear the field's error as soon as the user starts fixing it.
    setErrors((current) => ({
      ...current,
      fieldErrors: { ...current.fieldErrors, [name]: undefined },
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { args, errors: fieldErrors } = parseRecurringFields(fields, rule);
    setErrors({ fieldErrors });
    if (!args) {
      return;
    }

    setIsSubmitting(true);
    try {
      await updateRecurring(args);
      onSaved();
    } catch (error) {
      setErrors(getRecurringErrors(error));
      setIsSubmitting(false);
    }
  }

  return { fields, errors, isSubmitting, setField, handleSubmit };
}
