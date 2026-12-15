import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../../convex/_generated/api";
import type { Doc } from "../../../../convex/_generated/dataModel";
import {
  ASSET_TYPES,
  LIQUID_ASSET_TYPES,
  type AssetType,
} from "../../../../convex/lib/assetTypes";
import { parseMoney, toAmountInputValue } from "../../../lib/money";

/** Same limit as MAX_LABEL_LENGTH in convex/netWorth.ts. */
export const MAX_LABEL_LENGTH = 80;

export const REQUIRED_FIELD_MESSAGE = "Aquest camp és obligatori";
export const INVALID_AMOUNT_FORMAT_MESSAGE = "Escriu un import vàlid, per exemple 12,50.";
export const ZERO_AMOUNT_MESSAGE = "L'import ha de ser més gran que zero.";
export const MISSING_ASSET_TYPE_MESSAGE = "Tria un tipus d'actiu.";
export const INVALID_DUE_DATE_MESSAGE = "La data de venciment no és vàlida.";

/** Same texts as the backend validators in convex/netWorth.ts. */
export const LABEL_MESSAGES = {
  asset: {
    empty: "El nom de l'actiu és obligatori.",
    tooLong: "El nom de l'actiu és massa llarg.",
  },
  debt: {
    empty: "El concepte del deute és obligatori.",
    tooLong: "El concepte del deute és massa llarg.",
  },
} as const;

export type FormAlertMessage = {
  title: string;
  description: string;
};

/** Shown when the backend fails for a reason that is not tied to one field. */
export const SAVE_ERROR_ALERT: FormAlertMessage = {
  title: "No s'ha pogut desar",
  description: "Torna-ho a provar d'aquí a una estona.",
};

/** Shown when saving an edit fails because the item was deleted meanwhile. */
export const NOT_FOUND_ALERT: FormAlertMessage = {
  title: "No s'ha trobat",
  description: "Potser s'ha eliminat. Torna a la pantalla principal.",
};

export type NetWorthKind = "asset" | "debt";

/** The stored asset or debt that the edit screen starts from. */
export type NetWorthItem =
  | { kind: "asset"; asset: Doc<"assets"> }
  | { kind: "debt"; debt: Doc<"debts"> };

/** Raw form values, as the user types them. */
export type NetWorthFields = {
  kind: NetWorthKind;
  /** Asset name or debt concept. */
  label: string;
  /** Only used for assets. */
  assetType: AssetType | "";
  /** Euros as typed, e.g. "12,50". */
  amount: string;
  /** Only used for debts: day from the date input, "YYYY-MM-DD". */
  dueDate: string;
};

type ValidatedField = Exclude<keyof NetWorthFields, "kind">;

export type NetWorthFieldErrors = Partial<Record<ValidatedField, string>>;

/** What to send to the backend: the mutation to call and its arguments. */
export type NetWorthRequest =
  | { kind: "asset"; args: { name: string; type: AssetType; amountCents: number } }
  | { kind: "debt"; args: { concept: string; amountCents: number; dueDate: number } };

export type NetWorthErrors = {
  fieldErrors: NetWorthFieldErrors;
  alert?: FormAlertMessage;
};

export const EMPTY_NET_WORTH_FIELDS: NetWorthFields = {
  kind: "asset",
  label: "",
  assetType: "",
  amount: "",
  dueDate: "",
};

/** Local midnight of a "YYYY-MM-DD" date input value, or null if it is not a real day. */
export function parseDueDateInput(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  // new Date() rolls 2026-02-30 over to March: reject days that do not exist.
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date.getTime();
}

/** Inverse of parseDueDateInput: the local day of a timestamp as "YYYY-MM-DD". */
export function toDueDateInputValue(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Form values that show a stored asset or debt as the user would have typed it. */
export function itemToFields(item: NetWorthItem): NetWorthFields {
  if (item.kind === "asset") {
    return {
      kind: "asset",
      label: item.asset.name,
      assetType: item.asset.type,
      amount: toAmountInputValue(item.asset.amountCents),
      dueDate: "",
    };
  }
  return {
    kind: "debt",
    label: item.debt.concept,
    assetType: "",
    amount: toAmountInputValue(item.debt.amountCents),
    dueDate: toDueDateInputValue(item.debt.dueDate),
  };
}

function isAssetType(value: string): value is AssetType {
  return (ASSET_TYPES as readonly string[]).includes(value);
}

/**
 * Euros as typed → positive integer cents. `allowZero` also accepts 0, only
 * when editing a debt: 0 pays it off (US3.4). `parseMoney` already rejects
 * negative amounts.
 */
function parseAmount(
  amount: string,
  allowZero: boolean,
): { amountCents: number | null; error?: string } {
  if (amount.trim() === "") {
    return { amountCents: null, error: REQUIRED_FIELD_MESSAGE };
  }
  const amountCents = parseMoney(amount);
  if (amountCents === null) {
    return { amountCents: null, error: INVALID_AMOUNT_FORMAT_MESSAGE };
  }
  if (amountCents === 0 && !allowZero) {
    return { amountCents: null, error: ZERO_AMOUNT_MESSAGE };
  }
  return { amountCents };
}

/**
 * Checks the fields of the chosen kind with the same rules as the backend and
 * builds the request. `request` is null while there is any error.
 * `allowZeroAmount` is only for editing a debt (0 pays it off, US3.4) or an
 * account (0 lets it be closed, US3.5): see `allowsZeroAmount`.
 * New items and other assets still need an amount greater than zero.
 */
export function parseNetWorthFields(
  fields: NetWorthFields,
  { allowZeroAmount = false }: { allowZeroAmount?: boolean } = {},
): {
  request: NetWorthRequest | null;
  errors: NetWorthFieldErrors;
} {
  const errors: NetWorthFieldErrors = {};

  const label = fields.label.trim();
  if (label === "") {
    errors.label = LABEL_MESSAGES[fields.kind].empty;
  } else if (label.length > MAX_LABEL_LENGTH) {
    errors.label = LABEL_MESSAGES[fields.kind].tooLong;
  }

  const { amountCents, error: amountError } = parseAmount(fields.amount, allowZeroAmount);
  if (amountError) {
    errors.amount = amountError;
  }

  if (fields.kind === "asset") {
    const type = isAssetType(fields.assetType) ? fields.assetType : null;
    if (type === null) {
      errors.assetType = MISSING_ASSET_TYPE_MESSAGE;
    }
    if (Object.keys(errors).length > 0 || amountCents === null || type === null) {
      return { request: null, errors };
    }
    return { request: { kind: "asset", args: { name: label, type, amountCents } }, errors };
  }

  const dueDate = fields.dueDate === "" ? null : parseDueDateInput(fields.dueDate);
  if (fields.dueDate === "") {
    errors.dueDate = REQUIRED_FIELD_MESSAGE;
  } else if (dueDate === null) {
    errors.dueDate = INVALID_DUE_DATE_MESSAGE;
  }
  if (Object.keys(errors).length > 0 || amountCents === null || dueDate === null) {
    return { request: null, errors };
  }
  return { request: { kind: "debt", args: { concept: label, amountCents, dueDate } }, errors };
}

/**
 * Whether the amount may be 0, with the same rules as the backend. Only when
 * editing: a debt at 0 is paid off (US3.4), and an account (bank account or
 * cash) at 0 can then be closed (US3.5). Like `updateAsset`, it depends on the
 * type being saved, not the stored one.
 */
export function allowsZeroAmount(item: NetWorthItem | undefined, fields: NetWorthFields): boolean {
  if (item === undefined) {
    return false;
  }
  if (item.kind === "debt") {
    return true;
  }
  return fields.kind === "asset" && isAssetType(fields.assetType)
    ? LIQUID_ASSET_TYPES.includes(fields.assetType)
    : false;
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

const FIELD_BY_ERROR_CODE: Record<string, ValidatedField> = {
  INVALID_NAME: "label",
  INVALID_CONCEPT: "label",
  INVALID_AMOUNT: "amount",
  INVALID_DUE_DATE: "dueDate",
};

/** Turns an error from a create or update mutation into messages for the form. */
export function getNetWorthErrors(error: unknown): NetWorthErrors {
  if (error instanceof ConvexError && isCodedError(error.data)) {
    if (error.data.code === "NOT_FOUND") {
      return { fieldErrors: {}, alert: NOT_FOUND_ALERT };
    }
    const field = FIELD_BY_ERROR_CODE[error.data.code];
    if (field) {
      return { fieldErrors: { [field]: error.data.message } };
    }
  }
  return { fieldErrors: {}, alert: SAVE_ERROR_ALERT };
}

/**
 * Form state and submit logic for the new and edit asset or debt screens (US3.2).
 * With `item` the form starts filled in and saving updates it instead of creating.
 */
export function useNetWorthForm(item?: NetWorthItem) {
  const createAsset = useMutation(api.netWorth.createAsset);
  const createDebt = useMutation(api.netWorth.createDebt);
  const updateAsset = useMutation(api.netWorth.updateAsset);
  const updateDebt = useMutation(api.netWorth.updateDebt);
  const navigate = useNavigate();
  const [fields, setFields] = useState<NetWorthFields>(() =>
    item ? itemToFields(item) : EMPTY_NET_WORTH_FIELDS,
  );
  const [errors, setErrors] = useState<NetWorthErrors>({ fieldErrors: {} });
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setField<K extends keyof NetWorthFields>(name: K, value: NetWorthFields[K]) {
    setFields((current) => ({ ...current, [name]: value }));
    // Switching between asset and debt changes which fields count, so start clean.
    setErrors((current) =>
      name === "kind"
        ? { fieldErrors: {} }
        : { ...current, fieldErrors: { ...current.fieldErrors, [name]: undefined } },
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const { request, errors: fieldErrors } = parseNetWorthFields(fields, {
      allowZeroAmount: allowsZeroAmount(item, fields),
    });
    setErrors({ fieldErrors });
    if (!request) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (request.kind === "asset") {
        if (item?.kind === "asset") {
          await updateAsset({ assetId: item.asset._id, ...request.args });
        } else {
          await createAsset(request.args);
        }
      } else if (item?.kind === "debt") {
        await updateDebt({ debtId: item.debt._id, ...request.args });
      } else {
        await createDebt(request.args);
      }
      navigate("/", { replace: true });
    } catch (error) {
      setErrors(getNetWorthErrors(error));
      setIsSubmitting(false);
    }
  }

  return { fields, errors, isSubmitting, setField, handleSubmit };
}
