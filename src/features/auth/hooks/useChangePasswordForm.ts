import { useAction } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "../../../../convex/_generated/api";
import { assertValidPassword } from "../../../../convex/lib/validation";
import { getCodedError, validateField } from "../accountErrors";
import { LOGIN_ERROR_ALERT } from "./useLoginForm";
import { REQUIRED_FIELD_MESSAGE, type FormAlertMessage } from "./useRegisterForm";

export const CHANGE_PASSWORD_ERROR_ALERT: FormAlertMessage = {
  title: "No s'ha pogut canviar la contrasenya",
  description: "Torna-ho a provar d'aquí a una estona.",
};

export type ChangePasswordFields = { currentPassword: string; newPassword: string };

export type ChangePasswordErrors = {
  fieldErrors: Partial<Record<keyof ChangePasswordFields, string>>;
  alert?: FormAlertMessage;
};

const EMPTY_FIELDS: ChangePasswordFields = { currentPassword: "", newPassword: "" };

/** The current password is only required; the new one follows the sign-up rules. */
export function validateChangePasswordFields(
  fields: ChangePasswordFields,
): ChangePasswordErrors["fieldErrors"] {
  const errors: ChangePasswordErrors["fieldErrors"] = {};
  if (fields.currentPassword === "") {
    errors.currentPassword = REQUIRED_FIELD_MESSAGE;
  }
  const newPasswordError = validateField(fields.newPassword, assertValidPassword);
  if (newPasswordError !== undefined) {
    errors.newPassword = newPasswordError;
  }
  return errors;
}

/** Turns an error from `users.changePassword` into messages for the form (AC2). */
export function getChangePasswordErrors(error: unknown): ChangePasswordErrors {
  const coded = getCodedError(error);
  if (coded?.code === "INVALID_CREDENTIALS") {
    // Same generic error as the login screen.
    return { fieldErrors: {}, alert: LOGIN_ERROR_ALERT };
  }
  if (coded?.code === "INVALID_PASSWORD") {
    return { fieldErrors: { newPassword: coded.message } };
  }
  return { fieldErrors: {}, alert: CHANGE_PASSWORD_ERROR_ALERT };
}

/** Form state and submit logic to change the password (US1.3 AC2). */
export function useChangePasswordForm() {
  const changePassword = useAction(api.users.changePassword);
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [errors, setErrors] = useState<ChangePasswordErrors>({ fieldErrors: {} });
  const [isSaved, setIsSaved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setField(name: keyof ChangePasswordFields, value: string) {
    setFields((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({
      ...current,
      fieldErrors: { ...current.fieldErrors, [name]: undefined },
    }));
    setIsSaved(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setIsSaved(false);
    const fieldErrors = validateChangePasswordFields(fields);
    setErrors({ fieldErrors });
    if (Object.keys(fieldErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      await changePassword(fields);
      setFields(EMPTY_FIELDS);
      setIsSaved(true);
    } catch (error) {
      setErrors(getChangePasswordErrors(error));
    }
    setIsSubmitting(false);
  }

  return { fields, errors, isSaved, isSubmitting, setField, handleSubmit };
}
