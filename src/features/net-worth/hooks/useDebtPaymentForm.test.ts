import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import type { AssetType } from "../../../../convex/lib/assetTypes";
import { selectAccountOptions } from "../../../lib/accountOptions";
import { formatMoney } from "../../../lib/money";
import {
  DEBT_PAID_OFF_ALERT,
  emptyDebtPaymentFields,
  getDebtPaymentErrors,
  INVALID_DATE_MESSAGE,
  MISSING_ACCOUNT_MESSAGE,
  parseDebtPaymentFields,
  PAYMENT_ERROR_ALERT,
  paysDebtOff,
  type DebtPaymentFields,
} from "./useDebtPaymentForm";
import { INVALID_AMOUNT_FORMAT_MESSAGE, REQUIRED_FIELD_MESSAGE } from "./useNetWorthForm";

// US3.4: «Registrar un pagament» of a debt.

const NOW = new Date(2026, 11, 7, 10, 30).getTime();

function asset(
  id: string,
  name: string,
  type: AssetType,
  amountCents: number,
  closedAt?: number,
): Doc<"assets"> {
  return {
    _id: id as Id<"assets">,
    _creationTime: 0,
    userId: "user1" as Id<"users">,
    name,
    type,
    amountCents,
    ...(closedAt === undefined ? {} : { closedAt }),
  };
}

const BANK_ID = "bank" as Id<"assets">;
const CASH_ID = "cash" as Id<"assets">;
const ASSETS = [
  asset("bank", "Compte corrent", "bankAccount", 325000),
  asset("cash", "Efectiu", "cash", 30000),
];
const ACCOUNTS = selectAccountOptions(ASSETS);
const CASH_ONLY = selectAccountOptions([ASSETS[1]]);

const DEBT: Doc<"debts"> = {
  _id: "debt1" as Id<"debts">,
  _creationTime: 0,
  userId: "user1" as Id<"users">,
  concept: "Préstec del cotxe",
  amountCents: 380000,
  dueDate: new Date(2028, 2, 15).getTime(),
};

function fields(overrides: Partial<DebtPaymentFields> = {}): DebtPaymentFields {
  return { amount: "600,00", date: "2026-12-07", accountId: BANK_ID, ...overrides };
}

function parse(values: DebtPaymentFields) {
  return parseDebtPaymentFields(values, DEBT, ACCOUNTS, NOW);
}

describe("accounts to pay from (US3.5)", () => {
  it("are the open bank accounts and cash only", () => {
    const fund = asset("fund", "Fons indexat", "investment", 1400000);
    const closed = asset("old", "Compte antic", "bankAccount", 0, 1);

    expect(selectAccountOptions([...ASSETS, fund, closed]).map((account) => account.id)).toEqual([
      BANK_ID,
      CASH_ID,
    ]);
  });
});

describe("emptyDebtPaymentFields", () => {
  it("starts dated today with no account chosen when there are several", () => {
    expect(emptyDebtPaymentFields(NOW, ACCOUNTS)).toEqual({
      amount: "",
      date: "2026-12-07",
      accountId: "",
    });
  });

  it("chooses the account when there is only one", () => {
    expect(emptyDebtPaymentFields(NOW, CASH_ONLY).accountId).toBe(CASH_ID);
  });
});

describe("paysDebtOff", () => {
  it("is true when the amount is exactly what is pending", () => {
    expect(paysDebtOff(fields({ amount: "3800" }), 380000)).toBe(true);
  });

  it("is false for a partial payment or an amount that is not valid", () => {
    expect(paysDebtOff(fields({ amount: "600" }), 380000)).toBe(false);
    expect(paysDebtOff(fields({ amount: "abc" }), 380000)).toBe(false);
  });
});

describe("parseDebtPaymentFields", () => {
  it("builds the arguments of debtPayments.record", () => {
    const { args, errors } = parse(fields());

    expect(errors).toEqual({});
    expect(args).toEqual({
      debtId: DEBT._id,
      accountId: BANK_ID,
      amountCents: 60000,
      date: NOW,
    });
  });

  it("asks for every field when the form is empty", () => {
    const { args, errors } = parse({ amount: "", date: "", accountId: "" });

    expect(args).toBeNull();
    expect(errors).toEqual({
      amount: REQUIRED_FIELD_MESSAGE,
      date: REQUIRED_FIELD_MESSAGE,
      accountId: MISSING_ACCOUNT_MESSAGE,
    });
  });

  it("rejects an amount that is not valid or is zero", () => {
    expect(parse(fields({ amount: "12,345" })).errors.amount).toBe(INVALID_AMOUNT_FORMAT_MESSAGE);
    expect(parse(fields({ amount: "0" })).errors.amount).toBe(
      "L'import ha de ser més gran que zero.",
    );
  });

  it("rejects a day that does not exist", () => {
    expect(parse(fields({ date: "2026-02-30" })).errors.date).toBe(INVALID_DATE_MESSAGE);
  });

  it("does not let the amount exceed what is pending", () => {
    const { args, errors } = parse(fields({ amount: "4000" }));

    expect(args).toBeNull();
    expect(errors.amount).toBe(`L'import supera el que queda per pagar (${formatMoney(380000)}).`);
  });

  it("does not let the amount exceed the account's balance", () => {
    const { args, errors } = parse(fields({ amount: "3500" }));

    expect(args).toBeNull();
    expect(errors.accountId).toBe(`No hi ha prou saldo a Compte corrent (${formatMoney(325000)}).`);
  });

  it("allows paying the whole pending amount and the whole balance", () => {
    expect(parse(fields({ amount: "300", accountId: CASH_ID })).args?.amountCents).toBe(30000);
  });

  it("rejects an account that is not in the list", () => {
    expect(parse(fields({ accountId: "fund" as Id<"assets"> })).errors.accountId).toBe(MISSING_ACCOUNT_MESSAGE);
  });
});

describe("getDebtPaymentErrors", () => {
  function convexError(data: Record<string, string | number>) {
    return new ConvexError(data);
  }

  it("shows what is pending under the amount", () => {
    const error = convexError({
      code: "AMOUNT_EXCEEDS_DEBT",
      message: "L'import supera el que queda per pagar.",
      pendingCents: 380000,
    });

    expect(getDebtPaymentErrors(error)).toEqual({
      fieldErrors: { amount: `L'import supera el que queda per pagar (${formatMoney(380000)}).` },
    });
  });

  it("shows the account's balance under the account", () => {
    const error = convexError({
      code: "INSUFFICIENT_BALANCE",
      message: "No hi ha prou saldo al compte.",
      balanceCents: 325000,
      accountName: "Compte corrent",
    });

    expect(getDebtPaymentErrors(error)).toEqual({
      fieldErrors: { accountId: `No hi ha prou saldo a Compte corrent (${formatMoney(325000)}).` },
    });
  });

  it("puts the amount, date and account errors under their fields", () => {
    expect(getDebtPaymentErrors(convexError({ code: "INVALID_AMOUNT", message: "A" }))).toEqual({
      fieldErrors: { amount: "A" },
    });
    expect(getDebtPaymentErrors(convexError({ code: "INVALID_DATE", message: "D" }))).toEqual({
      fieldErrors: { date: "D" },
    });
    expect(getDebtPaymentErrors(convexError({ code: "INVALID_ACCOUNT", message: "C" }))).toEqual({
      fieldErrors: { accountId: "C" },
    });
  });

  it("explains that the debt is already paid off", () => {
    expect(
      getDebtPaymentErrors(convexError({ code: "DEBT_PAID_OFF", message: "Ja liquidat." })),
    ).toEqual({ fieldErrors: {}, alert: DEBT_PAID_OFF_ALERT });
  });

  it("says what was not found", () => {
    const error = convexError({ code: "NOT_FOUND", message: "No s'ha trobat aquest compte." });

    expect(getDebtPaymentErrors(error).alert?.description).toBe("No s'ha trobat aquest compte.");
  });

  it("asks to try again for any other error", () => {
    expect(getDebtPaymentErrors(new Error("network"))).toEqual({
      fieldErrors: {},
      alert: PAYMENT_ERROR_ALERT,
    });
  });
});
