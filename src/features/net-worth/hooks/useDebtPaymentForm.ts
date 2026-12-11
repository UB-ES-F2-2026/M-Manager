import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type FormEvent } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { LIQUID_ASSET_TYPES } from "../../../../convex/lib/assetTypes";
import { assertValidAmountCents } from "../../../../convex/lib/validation";
import { formatMoney, parseMoney } from "../../../lib/money";
import { parseDateInput, toDateInputValue } from "../../transactions/hooks/useTransactionForm";
import {
  INVALID_AMOUNT_FORMAT_MESSAGE,
  REQUIRED_FIELD_MESSAGE,
  type FormAlertMessage,
} from "./useNetWorthForm";

export const INVALID_DATE_MESSAGE = "La data no és vàlida.";
export const MISSING_ACCOUNT_MESSAGE = "Tria un compte.";

/** Shown when the backend fails for a reason that is not tied to one field. */
export const PAYMENT_ERROR_ALERT: FormAlertMessage = {
  title: "No s'ha pogut registrar el pagament",
  description: "Torna-ho a provar d'aquí a una estona.",
};

/** Shown when the debt was paid off meanwhile (`DEBT_PAID_OFF`). */
export const DEBT_PAID_OFF_ALERT: FormAlertMessage = {
  title: "Aquest deute ja està liquidat",
  description: "Ja no queda res per pagar.",
};

/** «L'import supera el que queda per pagar (3.800,00 €).» (US3.4 AC3). */
export function amountExceedsDebtMessage(pendingCents: number): string {
  return `L'import supera el que queda per pagar (${formatMoney(pendingCents)}).`;
}

/** «No hi ha prou saldo a Compte corrent (3.250,00 €).» (US3.4 AC3). */
export function insufficientBalanceMessage(accountName: string, balanceCents: number): string {
  return `No hi ha prou saldo a ${accountName} (${formatMoney(balanceCents)}).`;
}

/** Raw form values, as the user types them. */
export type DebtPaymentFields = {
  /** Euros as typed, e.g. "600,00". */
  amount: string;
  /** Day from the date input, "YYYY-MM-DD". */
  date: string;
  /** Id of the chosen account, or "" while none is chosen. */
  accountId: string;
};

export type DebtPaymentFieldErrors = Partial<Record<keyof DebtPaymentFields, string>>;

export type DebtPaymentErrors = {
  fieldErrors: DebtPaymentFieldErrors;
  alert?: FormAlertMessage;
};

/** Arguments of `api.debtPayments.record`. */
export type RecordDebtPaymentArgs = {
  debtId: Id<"debts">;
  accountId: Id<"assets">;
  amountCents: number;
  date: number;
};

/**
 * Accounts a debt can be paid from: bank accounts and cash, the same types
 * the backend accepts (`INVALID_ACCOUNT` otherwise).
 */
export function selectPaymentAccounts(assets: Doc<"assets">[]): Doc<"assets">[] {
  return assets.filter((asset) => LIQUID_ASSET_TYPES.includes(asset.type));
}

/**
 * Empty form: dated today. With a single account it comes already chosen;
 * with more, the user has to pick one, so a payment never comes out of the
 * wrong account by mistake.
 */
export function emptyDebtPaymentFields(
  nowMs: number,
  accounts: Doc<"assets">[],
): DebtPaymentFields {
  return {
    amount: "",
    date: toDateInputValue(nowMs),
    accountId: accounts.length === 1 ? accounts[0]._id : "",
  };
}

function parseAmount(amount: string): { amountCents: number | null; error?: string } {
  if (amount.trim() === "") {
    return { amountCents: null, error: REQUIRED_FIELD_MESSAGE };
  }
  const amountCents = parseMoney(amount);
  if (amountCents === null) {
    return { amountCents: null, error: INVALID_AMOUNT_FORMAT_MESSAGE };
  }
  try {
    assertValidAmountCents(amountCents);
  } catch (error) {
    if (error instanceof ConvexError && isCodedError(error.data)) {
      return { amountCents: null, error: error.data.message };
    }
    throw error;
  }
  return { amountCents };
}

/** True when the amount typed is exactly what is pending: the debt will be paid off. */
export function paysDebtOff(fields: DebtPaymentFields, pendingCents: number): boolean {
  return parseMoney(fields.amount) === pendingCents;
}

/**
 * Checks the fields with the same rules as `debtPayments.record` and builds
 * its arguments. `args` is null while there is any error. Like the backend,
 * the amount cannot exceed what is pending nor the account's balance.
 */
export function parseDebtPaymentFields(
  fields: DebtPaymentFields,
  debt: Doc<"debts">,
  accounts: Doc<"assets">[],
  nowMs: number,
): { args: RecordDebtPaymentArgs | null; errors: DebtPaymentFieldErrors } {
  const errors: DebtPaymentFieldErrors = {};

  const { amountCents, error: amountError } = parseAmount(fields.amount);
  if (amountError) {
    errors.amount = amountError;
  } else if (amountCents !== null && amountCents > debt.amountCents) {
    errors.amount = amountExceedsDebtMessage(debt.amountCents);
  }

  const date = fields.date === "" ? null : parseDateInput(fields.date, nowMs);
  if (fields.date === "") {
    errors.date = REQUIRED_FIELD_MESSAGE;
  } else if (date === null) {
    errors.date = INVALID_DATE_MESSAGE;
  }

  const account = accounts.find((item) => item._id === fields.accountId) ?? null;
  if (account === null) {
    errors.accountId = MISSING_ACCOUNT_MESSAGE;
  } else if (amountCents !== null && !errors.amount && amountCents > account.amountCents) {
    errors.accountId = insufficientBalanceMessage(account.name, account.amountCents);
  }

  if (Object.keys(errors).length > 0 || amountCents === null || date === null || !account) {
    return { args: null, errors };
  }
  return { args: { debtId: debt._id, accountId: account._id, amountCents, date }, errors };
}

type CodedErrorData = { code: string; message: string } & Record<string, unknown>;

function isCodedError(data: unknown): data is CodedErrorData {
  return (
    typeof data === "object" &&
    data !== null &&
    "code" in data &&
    typeof data.code === "string" &&
    "message" in data &&
    typeof data.message === "string"
  );
}

/** Turns an error from `api.debtPayments.record` into messages for the form. */
export function getDebtPaymentErrors(error: unknown): DebtPaymentErrors {
  if (!(error instanceof ConvexError) || !isCodedError(error.data)) {
    return { fieldErrors: {}, alert: PAYMENT_ERROR_ALERT };
  }
  const data = error.data;
  switch (data.code) {
    case "INVALID_AMOUNT":
      return { fieldErrors: { amount: data.message } };
    case "AMOUNT_EXCEEDS_DEBT":
      return {
        fieldErrors: {
          amount:
            typeof data.pendingCents === "number"
              ? amountExceedsDebtMessage(data.pendingCents)
              : data.message,
        },
      };
    case "INVALID_DATE":
      return { fieldErrors: { date: data.message } };
    case "INVALID_ACCOUNT":
      return { fieldErrors: { accountId: data.message } };
    case "INSUFFICIENT_BALANCE":
      return {
        fieldErrors: {
          accountId:
            typeof data.accountName === "string" && typeof data.balanceCents === "number"
              ? insufficientBalanceMessage(data.accountName, data.balanceCents)
              : data.message,
        },
      };
    case "DEBT_PAID_OFF":
      return { fieldErrors: {}, alert: DEBT_PAID_OFF_ALERT };
    case "NOT_FOUND":
      return {
        fieldErrors: {},
        alert: { title: PAYMENT_ERROR_ALERT.title, description: data.message },
      };
    default:
      return { fieldErrors: {}, alert: PAYMENT_ERROR_ALERT };
  }
}

/**
 * Form state and submit logic of «Registrar un pagament» (US3.4).
 * `accounts` are the user's bank accounts and cash (`selectPaymentAccounts`).
 */
export function useDebtPaymentForm(
  debt: Doc<"debts">,
  accounts: Doc<"assets">[],
  onPaid: () => void,
) {
  const recordPayment = useMutation(api.debtPayments.record);
  const [fields, setFields] = useState<DebtPaymentFields>(() =>
    emptyDebtPaymentFields(Date.now(), accounts),
  );
  const [errors, setErrors] = useState<DebtPaymentErrors>({ fieldErrors: {} });
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setField<K extends keyof DebtPaymentFields>(name: K, value: DebtPaymentFields[K]) {
    setFields((current) => ({ ...current, [name]: value }));
    // A new amount can also fix «No hi ha prou saldo», shown under the account.
    setErrors((current) => ({
      ...current,
      fieldErrors: {
        ...current.fieldErrors,
        [name]: undefined,
        ...(name === "amount" ? { accountId: undefined } : {}),
      },
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const { args, errors: fieldErrors } = parseDebtPaymentFields(
      fields,
      debt,
      accounts,
      Date.now(),
    );
    setErrors({ fieldErrors });
    if (!args) {
      return;
    }

    setIsSubmitting(true);
    try {
      await recordPayment(args);
      onPaid();
    } catch (error) {
      setErrors(getDebtPaymentErrors(error));
      setIsSubmitting(false);
    }
  }

  return { fields, errors, isSubmitting, setField, handleSubmit };
}
