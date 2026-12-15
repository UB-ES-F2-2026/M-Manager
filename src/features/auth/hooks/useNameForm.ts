import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "../../../../convex/_generated/api";
import { assertValidName } from "../../../../convex/lib/validation";
import { getCodedError, validateField } from "../accountErrors";

export const SAVE_NAME_ERROR_MESSAGE = "No s'ha pogut desar el nom. Torna-ho a provar.";

/** Form state and submit logic to change the user's name (US1.3 AC1). */
export function useNameForm(currentName: string) {
  const updateName = useMutation(api.users.updateName);
  const [name, setNameValue] = useState(currentName);
  const [error, setError] = useState<string | undefined>();
  const [isSaved, setIsSaved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setName(value: string) {
    setNameValue(value);
    setError(undefined);
    setIsSaved(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setIsSaved(false);
    const validationError = validateField(name, assertValidName);
    setError(validationError);
    if (validationError !== undefined) {
      return;
    }

    setIsSubmitting(true);
    try {
      const trimmed = name.trim();
      await updateName({ name: trimmed });
      setNameValue(trimmed);
      setIsSaved(true);
    } catch (failure) {
      const coded = getCodedError(failure);
      setError(coded?.code === "INVALID_NAME" ? coded.message : SAVE_NAME_ERROR_MESSAGE);
    }
    setIsSubmitting(false);
  }

  return { name, error, isSaved, isSubmitting, setName, handleSubmit };
}
