import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import {
  INVALID_AMOUNT_FORMAT_MESSAGE,
  INVALID_DATE_MESSAGE,
  REQUIRED_FIELD_MESSAGE,
} from "../../transactions/hooks/useTransactionForm";
import {
  availableBalanceCents,
  emptyTransferFields,
  getTransferErrors,
  insufficientBalanceMessage,
  MISSING_ACCOUNT_MESSAGE,
  parseTransferFields,
  SAME_ACCOUNT_MESSAGE,
  TRANSFER_SAVE_ERROR_ALERT,
  transferToFields,
  type TransferFields,
} from "./useTransferForm";

// Local time, so the tests do not depend on the machine's time zone.
const NOW = new Date(2026, 11, 11, 18, 30, 15, 250).getTime();

const CURRENT = "current" as Id<"assets">;
const SAVINGS = "savings" as Id<"assets">;

function account(id: Id<"assets">, name: string, amountCents: number): Doc<"assets"> {
  return {
    _id: id,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    name,
    type: "bankAccount",
    amountCents,
  };
}

// AC1: «Compte corrent» with 1.000 € and «Estalvi» with 500 €.
const ACCOUNTS = [account(CURRENT, "Compte corrent", 100000), account(SAVINGS, "Estalvi", 50000)];

const VALID: TransferFields = {
  fromAccountId: CURRENT,
  toAccountId: SAVINGS,
  amount: "200",
  date: "2026-12-11",
  concept: "",
};

describe("emptyTransferFields", () => {
  it("starts with no accounts, dated today and without a concept", () => {
    expect(emptyTransferFields(NOW)).toEqual({
      fromAccountId: "",
      toAccountId: "",
      amount: "",
      date: "2026-12-11",
      concept: "",
    });
  });
});

describe("parseTransferFields", () => {
  it("builds the arguments of transfers.create (AC1: 200 € from current to savings)", () => {
    expect(parseTransferFields(VALID, NOW, ACCOUNTS)).toEqual({
      args: {
        fromAccountId: CURRENT,
        toAccountId: SAVINGS,
        amountCents: 20000,
        date: new Date(2026, 11, 11, 18, 30, 15, 250).getTime(),
      },
      errors: {},
    });
  });

  it("leaves an empty concept out so the backend stores «Transferència»", () => {
    const { args } = parseTransferFields({ ...VALID, concept: "   " }, NOW, ACCOUNTS);
    expect(args).not.toHaveProperty("concept");
  });

  it("sends a written concept trimmed", () => {
    const { args } = parseTransferFields({ ...VALID, concept: "  Estalvi del mes  " }, NOW, ACCOUNTS);
    expect(args?.concept).toBe("Estalvi del mes");
  });

  it("marks every required field", () => {
    expect(parseTransferFields({ ...emptyTransferFields(NOW), date: "" }, NOW, ACCOUNTS)).toEqual({
      args: null,
      errors: {
        fromAccountId: MISSING_ACCOUNT_MESSAGE,
        toAccountId: MISSING_ACCOUNT_MESSAGE,
        amount: REQUIRED_FIELD_MESSAGE,
        date: REQUIRED_FIELD_MESSAGE,
      },
    });
  });

  it("rejects the same account as origin and destination (AC2)", () => {
    expect(parseTransferFields({ ...VALID, toAccountId: CURRENT }, NOW, ACCOUNTS)).toEqual({
      args: null,
      errors: { toAccountId: SAME_ACCOUNT_MESSAGE },
    });
  });

  it("rejects a zero or badly written amount (AC2)", () => {
    expect(parseTransferFields({ ...VALID, amount: "0" }, NOW, ACCOUNTS).errors).toEqual({
      amount: "L'import ha de ser més gran que zero.",
    });
    for (const amount of ["-5", "abc", "12,345"]) {
      expect(parseTransferFields({ ...VALID, amount }, NOW, ACCOUNTS).errors).toEqual({
        amount: INVALID_AMOUNT_FORMAT_MESSAGE,
      });
    }
  });

  it("rejects more than the origin's balance, but allows all of it (AC2)", () => {
    expect(parseTransferFields({ ...VALID, amount: "1000,01" }, NOW, ACCOUNTS).errors).toEqual({
      amount: insufficientBalanceMessage("Compte corrent", 100000),
    });
    expect(parseTransferFields({ ...VALID, amount: "1000" }, NOW, ACCOUNTS).errors).toEqual({});
  });

  it("rejects a date that does not exist", () => {
    expect(parseTransferFields({ ...VALID, date: "2026-02-30" }, NOW, ACCOUNTS).errors).toEqual({
      date: INVALID_DATE_MESSAGE,
    });
  });

  it("rejects a concept longer than 80 characters", () => {
    const { errors } = parseTransferFields({ ...VALID, concept: "x".repeat(81) }, NOW, ACCOUNTS);
    expect(errors.concept).toEqual(expect.any(String));
  });
});

describe("insufficientBalanceMessage", () => {
  it("names the account and its balance", () => {
    expect(insufficientBalanceMessage("Compte corrent", 100000)).toMatch(
      /^No hi ha prou saldo a Compte corrent \(1\.000,00\s€\)\.$/,
    );
  });
});

describe("getTransferErrors", () => {
  it("shows the backend balance error under the amount", () => {
    const error = new ConvexError({
      code: "INSUFFICIENT_BALANCE",
      message: "No hi ha prou saldo al compte.",
      balanceCents: 50000,
      accountName: "Estalvi",
    });
    expect(getTransferErrors(error)).toEqual({
      fieldErrors: { amount: insufficientBalanceMessage("Estalvi", 50000) },
    });
  });

  it("shows the same-account error under «Cap a»", () => {
    const error = new ConvexError({ code: "SAME_ACCOUNT", message: SAME_ACCOUNT_MESSAGE });
    expect(getTransferErrors(error)).toEqual({ fieldErrors: { toAccountId: SAME_ACCOUNT_MESSAGE } });
  });

  it("falls back to a general alert for any other failure", () => {
    expect(getTransferErrors(new Error("Server Error"))).toEqual({
      fieldErrors: {},
      alert: TRANSFER_SAVE_ERROR_ALERT,
    });
    expect(
      getTransferErrors(new ConvexError({ code: "UNAUTHENTICATED", message: "Inicia sessió." })),
    ).toEqual({ fieldErrors: {}, alert: TRANSFER_SAVE_ERROR_ALERT });
  });
});

// US3.6 · AC4: editing a saved transfer of 200 € from «Compte corrent» to «Estalvi».
// The balances already include it: 800 € and 700 €.
const SAVED: Doc<"transfers"> = {
  _id: "transfer-1" as Id<"transfers">,
  _creationTime: 0,
  userId: "user-1" as Id<"users">,
  fromAccountId: CURRENT,
  toAccountId: SAVINGS,
  amountCents: 20000,
  date: new Date(2026, 11, 11, 9, 45).getTime(),
  concept: "Estalvi del mes",
};
const AFTER_SAVED = [account(CURRENT, "Compte corrent", 80000), account(SAVINGS, "Estalvi", 70000)];

describe("transferToFields", () => {
  it("fills the form with the saved transfer", () => {
    expect(transferToFields(SAVED)).toEqual({
      fromAccountId: CURRENT,
      toAccountId: SAVINGS,
      amount: "200,00",
      date: "2026-12-11",
      concept: "Estalvi del mes",
    });
  });

  it("saves the same values back, keeping the original time of day", () => {
    const { args } = parseTransferFields(transferToFields(SAVED), SAVED.date, AFTER_SAVED, SAVED);
    expect(args).toEqual({
      fromAccountId: CURRENT,
      toAccountId: SAVINGS,
      amountCents: 20000,
      date: SAVED.date,
      concept: "Estalvi del mes",
    });
  });
});

describe("availableBalanceCents", () => {
  it("is the balance when creating a transfer", () => {
    expect(availableBalanceCents(AFTER_SAVED[0])).toBe(80000);
  });

  it("gives the old origin its amount back and takes it from the old destination", () => {
    expect(availableBalanceCents(AFTER_SAVED[0], SAVED)).toBe(100000);
    expect(availableBalanceCents(AFTER_SAVED[1], SAVED)).toBe(50000);
  });
});

describe("parseTransferFields · editing", () => {
  it("counts the saved amount as available again", () => {
    // 900 € > 800 € left, but the 200 € of the saved transfer come back first.
    const fields = { ...transferToFields(SAVED), amount: "900" };
    expect(parseTransferFields(fields, NOW, AFTER_SAVED, SAVED).errors).toEqual({});
  });

  it("still rejects more than the origin would have", () => {
    const fields = { ...transferToFields(SAVED), amount: "1001" };
    expect(parseTransferFields(fields, NOW, AFTER_SAVED, SAVED).errors.amount).toBe(
      insufficientBalanceMessage("Compte corrent", 100000),
    );
  });
});

describe("getTransferErrors · accounts and editing", () => {
  it("shows an invalid account above the form, since it can be either account", () => {
    const message = "Només es pot fer servir un compte bancari o l'efectiu.";
    expect(getTransferErrors(new ConvexError({ code: "INVALID_ACCOUNT", message }))).toEqual({
      fieldErrors: {},
      alert: { title: TRANSFER_SAVE_ERROR_ALERT.title, description: message },
    });
  });

  it("says what was not found: the transfer or one of the accounts", () => {
    for (const message of ["No s'ha trobat aquesta transferència.", "No s'ha trobat aquest compte."]) {
      expect(getTransferErrors(new ConvexError({ code: "NOT_FOUND", message }))).toEqual({
        fieldErrors: {},
        alert: { title: TRANSFER_SAVE_ERROR_ALERT.title, description: message },
      });
    }
  });
});
