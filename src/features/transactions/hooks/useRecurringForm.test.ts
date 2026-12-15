import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { DAY_OF_MONTH_MESSAGE } from "../../../../convex/lib/recurrenceFrequencies";
import { NO_ACCOUNT, type AccountOption } from "../../../lib/accountOptions";
import {
  getRecurringErrors,
  parseRecurringFields,
  RECURRING_INVALID_ACTION_ALERT,
  RECURRING_NOT_FOUND_ALERT,
  RECURRING_SAVE_ERROR_ALERT,
  ruleToFields,
  type RecurringFields,
  type RecurringRule,
} from "./useRecurringForm";
import {
  INVALID_AMOUNT_FORMAT_MESSAGE,
  MISSING_CATEGORY_MESSAGE,
  REQUIRED_FIELD_MESSAGE,
} from "./useTransactionForm";

// US2.6: «Editar el recurrent» — amount, concept, account, category, frequency and day.

const BANK: AccountOption = {
  id: "account-1" as Id<"assets">,
  name: "Compte corrent",
  label: "Compte corrent",
  balanceCents: 325000,
};
const CASH: AccountOption = {
  id: "account-2" as Id<"assets">,
  name: "Efectiu",
  label: "Efectiu",
  balanceCents: 30000,
};

const RULE: RecurringRule = {
  _id: "rule-1" as Id<"recurringTransactions">,
  sourceTransactionId: "transaction-1" as Id<"transactions">,
  type: "expense",
  amountCents: 1299,
  category: "subscriptions",
  concept: "Netflix",
  frequency: "monthly",
  dayOfMonth: 24,
  monthOfYear: 11,
  status: "active",
};

const VALID_FIELDS: RecurringFields = {
  amount: "13,99",
  category: "subscriptions",
  concept: "  Netflix Premium  ",
  accountId: NO_ACCOUNT,
  frequency: "monthly",
  dayOfMonth: "1",
};

describe("ruleToFields", () => {
  it("starts the form with the saved values", () => {
    expect(ruleToFields({ ...RULE, accountId: BANK.id }, [BANK, CASH])).toEqual({
      amount: "12,99",
      category: "subscriptions",
      concept: "Netflix",
      accountId: BANK.id,
      frequency: "monthly",
      dayOfMonth: "24",
    });
  });

  it("starts with «Sense compte» when the payment has no account", () => {
    expect(ruleToFields(RULE, [BANK, CASH]).accountId).toBe(NO_ACCOUNT);
  });

  it("starts with «Sense compte» when its account no longer exists", () => {
    const accountId = "deleted" as Id<"assets">;

    expect(ruleToFields({ ...RULE, accountId }, [BANK, CASH]).accountId).toBe(NO_ACCOUNT);
  });
});

describe("parseRecurringFields", () => {
  it("builds the update arguments with the trimmed concept", () => {
    expect(parseRecurringFields(VALID_FIELDS, RULE)).toEqual({
      args: {
        recurringId: RULE._id,
        amountCents: 1399,
        category: "subscriptions",
        concept: "Netflix Premium",
        recurrence: { frequency: "monthly", dayOfMonth: 1, monthOfYear: 11 },
      },
      errors: {},
    });
  });

  it("sends the chosen account (US3.5)", () => {
    const { args } = parseRecurringFields({ ...VALID_FIELDS, accountId: CASH.id }, RULE);

    expect(args?.accountId).toBe(CASH.id);
  });

  it("sends no account for «Sense compte», so the saved one is removed", () => {
    const ruleWithAccount: RecurringRule = { ...RULE, accountId: BANK.id };

    const { args } = parseRecurringFields(VALID_FIELDS, ruleWithAccount);

    expect(args).not.toBeNull();
    expect(args).not.toHaveProperty("accountId");
  });

  it("keeps the saved month when the payment becomes yearly", () => {
    const { args } = parseRecurringFields({ ...VALID_FIELDS, frequency: "yearly" }, RULE);
    expect(args?.recurrence).toEqual({ frequency: "yearly", dayOfMonth: 1, monthOfYear: 11 });
  });

  it("asks for every empty field", () => {
    const { args, errors } = parseRecurringFields(
      { ...VALID_FIELDS, amount: " ", category: "", concept: " ", dayOfMonth: "" },
      RULE,
    );

    expect(args).toBeNull();
    expect(errors).toEqual({
      amount: REQUIRED_FIELD_MESSAGE,
      category: MISSING_CATEGORY_MESSAGE,
      concept: REQUIRED_FIELD_MESSAGE,
      dayOfMonth: DAY_OF_MONTH_MESSAGE,
    });
  });

  it("rejects an amount that is not money", () => {
    expect(parseRecurringFields({ ...VALID_FIELDS, amount: "abc" }, RULE).errors.amount).toBe(
      INVALID_AMOUNT_FORMAT_MESSAGE,
    );
  });

  it("uses the backend message for a zero amount", () => {
    const { errors } = parseRecurringFields({ ...VALID_FIELDS, amount: "0" }, RULE);
    expect(errors.amount).toBeTruthy();
    expect(errors.amount).not.toBe(INVALID_AMOUNT_FORMAT_MESSAGE);
  });

  it.each(["0", "29", "2,5", "dia"])("rejects the payment day %s", (dayOfMonth) => {
    expect(parseRecurringFields({ ...VALID_FIELDS, dayOfMonth }, RULE).errors.dayOfMonth).toBe(
      DAY_OF_MONTH_MESSAGE,
    );
  });
});

describe("getRecurringErrors", () => {
  it("puts field errors from the backend under their field", () => {
    const error = new ConvexError({ code: "INVALID_DAY_OF_MONTH", message: DAY_OF_MONTH_MESSAGE });
    expect(getRecurringErrors(error)).toEqual({
      fieldErrors: { dayOfMonth: DAY_OF_MONTH_MESSAGE },
    });
  });

  it.each([
    ["ACCOUNT_CLOSED", "El compte Compte antic està tancat."],
    ["INVALID_ACCOUNT", "Tria un compte bancari o l'efectiu."],
  ])("puts %s under «Compte»", (code, message) => {
    expect(getRecurringErrors(new ConvexError({ code, message }))).toEqual({
      fieldErrors: { accountId: message },
    });
  });

  it("explains when the recurring payment no longer exists", () => {
    const error = new ConvexError({ code: "NOT_FOUND", message: "No s'ha trobat aquest recurrent." });
    expect(getRecurringErrors(error).alert).toEqual(RECURRING_NOT_FOUND_ALERT);
  });

  it("explains when it can no longer be edited (finished meanwhile)", () => {
    const error = new ConvexError({ code: "INVALID_ACTION", message: "Aquesta acció no és vàlida." });
    expect(getRecurringErrors(error).alert).toEqual(RECURRING_INVALID_ACTION_ALERT);
  });

  it("shows a generic alert for anything else", () => {
    expect(getRecurringErrors(new Error("Network error"))).toEqual({
      fieldErrors: {},
      alert: RECURRING_SAVE_ERROR_ALERT,
    });
  });
});
