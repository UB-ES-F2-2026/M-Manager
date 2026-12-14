import { ConvexError } from "convex/values";
import { REQUIRED_FIELD_MESSAGE } from "./hooks/useRegisterForm";

export type CodedError = { code: string; message: string };

/** Code and message of an app error from the backend, or null for any other failure. */
export function getCodedError(error: unknown): CodedError | null {
  if (!(error instanceof ConvexError)) {
    return null;
  }
  const data: unknown = error.data;
  if (
    typeof data === "object" &&
    data !== null &&
    "code" in data &&
    typeof data.code === "string" &&
    "message" in data &&
    typeof data.message === "string"
  ) {
    return { code: data.code, message: data.message };
  }
  return null;
}

/** Required first, then the validator the backend also runs. Undefined when valid. */
export function validateField(
  value: string,
  validate: (value: string) => unknown,
): string | undefined {
  if (value.trim() === "") {
    return REQUIRED_FIELD_MESSAGE;
  }
  try {
    validate(value);
    return undefined;
  } catch (error) {
    return getCodedError(error)?.message;
  }
}
