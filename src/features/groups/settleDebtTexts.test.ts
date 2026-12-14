import { describe, expect, it } from "vitest";
import { formatMoney } from "../../lib/money";
import {
  balanceStatus,
  confirmReceiptDescription,
  insufficientBalanceMessage,
  pendingPaymentText,
  settleDebtDescription,
  transferSummary,
} from "./settleDebtTexts";

describe("balanceStatus", () => {
  it("says «Li deuen» in green when the balance is positive", () => {
    expect(balanceStatus(2500)).toEqual({ label: "Li deuen", className: "text-success" });
  });

  it("says «Deu» in red when the balance is negative", () => {
    expect(balanceStatus(-1)).toEqual({ label: "Deu", className: "text-danger" });
  });

  it("says «En pau» in grey when the balance is zero", () => {
    expect(balanceStatus(0)).toEqual({ label: "En pau", className: "text-slate-500" });
  });
});

describe("transferSummary", () => {
  it("names the debtor and the creditor", () => {
    expect(transferSummary({ fromName: "Anna", toName: "Pau" })).toBe("Anna paga a Pau");
  });

  it("uses a placeholder for members without a name", () => {
    expect(transferSummary({ fromName: "  ", toName: "Pau" })).toBe(
      "Membre sense nom paga a Pau",
    );
  });
});

describe("settleDebtDescription", () => {
  it("explains who pays how much to whom", () => {
    expect(settleDebtDescription({ fromName: "Anna", toName: "Pau", amountCents: 2550 })).toBe(
      `Es registrarà que Anna ha pagat ${formatMoney(2550)} a Pau. Aquesta acció no es pot desfer.`,
    );
  });
});

describe("pendingPaymentText", () => {
  it("says «{deutor} t'ha pagat {import}»", () => {
    expect(pendingPaymentText({ fromName: "Bert", amountCents: 3000 })).toBe(
      `Bert t'ha pagat ${formatMoney(3000)}`,
    );
  });

  it("names a member without a name like the rest of the group", () => {
    expect(pendingPaymentText({ fromName: " ", amountCents: 3000 })).toBe(
      `Membre sense nom t'ha pagat ${formatMoney(3000)}`,
    );
  });
});

describe("confirmReceiptDescription", () => {
  it("asks which account the amount arrived at", () => {
    expect(confirmReceiptDescription({ fromName: "Bert", amountCents: 3000 })).toBe(
      `Tria a quin compte t'han arribat els ${formatMoney(3000)} que t'ha pagat Bert. ` +
        "Aquell compte pujarà l'import.",
    );
  });
});

describe("insufficientBalanceMessage", () => {
  it("names the account and what it has", () => {
    expect(insufficientBalanceMessage("Compte nòmina", 2000)).toBe(
      `No hi ha prou saldo a Compte nòmina (${formatMoney(2000)}).`,
    );
  });
});
