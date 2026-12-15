import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { ASSET_TYPES } from "../../../../convex/lib/assetTypes";
import { ASSET_TYPE_LABELS } from "../assetTypeLabels";
import {
  allowsZeroAmount,
  EMPTY_NET_WORTH_FIELDS,
  getNetWorthErrors,
  INVALID_AMOUNT_FORMAT_MESSAGE,
  INVALID_DUE_DATE_MESSAGE,
  itemToFields,
  LABEL_MESSAGES,
  MAX_LABEL_LENGTH,
  MISSING_ASSET_TYPE_MESSAGE,
  NOT_FOUND_ALERT,
  parseDueDateInput,
  parseNetWorthFields,
  REQUIRED_FIELD_MESSAGE,
  SAVE_ERROR_ALERT,
  toDueDateInputValue,
  ZERO_AMOUNT_MESSAGE,
  type NetWorthFields,
  type NetWorthItem,
} from "./useNetWorthForm";

const VALID_ASSET: NetWorthFields = {
  kind: "asset",
  label: "  Compte d'estalvi  ",
  assetType: "bankAccount",
  amount: "3250,75",
  dueDate: "",
};

const VALID_DEBT: NetWorthFields = {
  kind: "debt",
  label: " Préstec del cotxe ",
  assetType: "",
  amount: "4500",
  dueDate: "2027-06-30",
};

describe("parseDueDateInput", () => {
  it("returns local midnight of the chosen day", () => {
    expect(parseDueDateInput("2027-06-30")).toBe(new Date(2027, 5, 30).getTime());
  });

  it("rejects days that do not exist and other formats", () => {
    expect(parseDueDateInput("2027-02-30")).toBeNull();
    expect(parseDueDateInput("30/06/2027")).toBeNull();
    expect(parseDueDateInput("")).toBeNull();
  });
});

describe("parseNetWorthFields · assets", () => {
  it("builds the createAsset arguments from valid fields", () => {
    expect(parseNetWorthFields(VALID_ASSET)).toEqual({
      request: {
        kind: "asset",
        args: { name: "Compte d'estalvi", type: "bankAccount", amountCents: 325075 },
      },
      errors: {},
    });
  });

  it("marks the empty fields of an asset, and ignores the due date", () => {
    expect(parseNetWorthFields(EMPTY_NET_WORTH_FIELDS)).toEqual({
      request: null,
      errors: {
        label: LABEL_MESSAGES.asset.empty,
        amount: REQUIRED_FIELD_MESSAGE,
        assetType: MISSING_ASSET_TYPE_MESSAGE,
      },
    });
  });

  it("rejects a name longer than the backend limit", () => {
    const label = "a".repeat(MAX_LABEL_LENGTH + 1);
    expect(parseNetWorthFields({ ...VALID_ASSET, label }).errors).toEqual({
      label: LABEL_MESSAGES.asset.tooLong,
    });
    expect(
      parseNetWorthFields({ ...VALID_ASSET, label: "a".repeat(MAX_LABEL_LENGTH) }).request,
    ).not.toBeNull();
  });
});

describe("parseNetWorthFields · debts", () => {
  it("builds the createDebt arguments from valid fields", () => {
    expect(parseNetWorthFields(VALID_DEBT)).toEqual({
      request: {
        kind: "debt",
        args: {
          concept: "Préstec del cotxe",
          amountCents: 450000,
          dueDate: new Date(2027, 5, 30).getTime(),
        },
      },
      errors: {},
    });
  });

  it("marks the empty fields of a debt, and ignores the asset type", () => {
    expect(parseNetWorthFields({ ...EMPTY_NET_WORTH_FIELDS, kind: "debt" })).toEqual({
      request: null,
      errors: {
        label: LABEL_MESSAGES.debt.empty,
        amount: REQUIRED_FIELD_MESSAGE,
        dueDate: REQUIRED_FIELD_MESSAGE,
      },
    });
  });

  it("rejects a due date that does not exist", () => {
    expect(parseNetWorthFields({ ...VALID_DEBT, dueDate: "2027-02-30" }).errors).toEqual({
      dueDate: INVALID_DUE_DATE_MESSAGE,
    });
  });
});

describe("parseNetWorthFields · amount", () => {
  it("rejects amounts that are not a positive number of euros", () => {
    for (const amount of ["abc", "-5", "12,345"]) {
      expect(parseNetWorthFields({ ...VALID_DEBT, amount }).errors).toEqual({
        amount: INVALID_AMOUNT_FORMAT_MESSAGE,
      });
    }
    expect(parseNetWorthFields({ ...VALID_DEBT, amount: "0" }).errors).toEqual({
      amount: ZERO_AMOUNT_MESSAGE,
    });
  });

  it("accepts 0 when editing a debt, which pays it off (US3.4)", () => {
    const { request, errors } = parseNetWorthFields(
      { ...VALID_DEBT, amount: "0" },
      { allowZeroAmount: true },
    );

    expect(errors).toEqual({});
    expect(request).toMatchObject({ kind: "debt", args: { amountCents: 0 } });
  });

  it("still rejects invalid amounts when 0 is allowed", () => {
    for (const amount of ["abc", "-5", ""]) {
      const { request, errors } = parseNetWorthFields(
        { ...VALID_DEBT, amount },
        { allowZeroAmount: true },
      );
      expect(request).toBeNull();
      expect(errors.amount).toBeDefined();
    }
  });
});

describe("allowsZeroAmount", () => {
  function assetItem(type: Doc<"assets">["type"]): NetWorthItem {
    return {
      kind: "asset",
      asset: {
        _id: "asset-1" as Id<"assets">,
        _creationTime: 0,
        userId: "user-1" as Id<"users">,
        name: "Compte corrent",
        type,
        amountCents: 1500,
      },
    };
  }

  const DEBT_ITEM: NetWorthItem = {
    kind: "debt",
    debt: {
      _id: "debt-1" as Id<"debts">,
      _creationTime: 0,
      userId: "user-1" as Id<"users">,
      concept: "Préstec del cotxe",
      amountCents: 450000,
      dueDate: new Date(2027, 5, 30).getTime(),
    },
  };

  it("allows 0 when editing a bank account or cash, so it can then be closed (US3.5)", () => {
    expect(allowsZeroAmount(assetItem("bankAccount"), VALID_ASSET)).toBe(true);
    expect(
      allowsZeroAmount(assetItem("cash"), { ...VALID_ASSET, assetType: "cash" }),
    ).toBe(true);
  });

  it("still allows 0 when editing a debt (US3.4)", () => {
    expect(allowsZeroAmount(DEBT_ITEM, VALID_DEBT)).toBe(true);
  });

  it("does not allow 0 when creating anything", () => {
    expect(allowsZeroAmount(undefined, VALID_ASSET)).toBe(false);
    expect(allowsZeroAmount(undefined, VALID_DEBT)).toBe(false);
  });

  it("does not allow 0 when editing any other asset", () => {
    for (const type of ["investment", "realEstate", "vehicle", "other"] as const) {
      expect(allowsZeroAmount(assetItem(type), { ...VALID_ASSET, assetType: type })).toBe(false);
    }
  });

  it("follows the type being saved, like the backend", () => {
    // An account turned into an investment needs more than 0, and the other way round.
    expect(
      allowsZeroAmount(assetItem("bankAccount"), { ...VALID_ASSET, assetType: "investment" }),
    ).toBe(false);
    expect(allowsZeroAmount(assetItem("investment"), VALID_ASSET)).toBe(true);
  });

  it("lets an account be saved with a balance of 0", () => {
    const fields = { ...VALID_ASSET, amount: "0" };
    const { request, errors } = parseNetWorthFields(fields, {
      allowZeroAmount: allowsZeroAmount(assetItem("bankAccount"), fields),
    });

    expect(errors).toEqual({});
    expect(request).toMatchObject({ kind: "asset", args: { amountCents: 0 } });
  });
});

describe("getNetWorthErrors", () => {
  it("shows backend validation errors under the matching field", () => {
    expect(
      getNetWorthErrors(
        new ConvexError({ code: "INVALID_CONCEPT", message: LABEL_MESSAGES.debt.tooLong }),
      ),
    ).toEqual({ fieldErrors: { label: LABEL_MESSAGES.debt.tooLong } });
    expect(
      getNetWorthErrors(new ConvexError({ code: "INVALID_AMOUNT", message: ZERO_AMOUNT_MESSAGE })),
    ).toEqual({ fieldErrors: { amount: ZERO_AMOUNT_MESSAGE } });
  });

  it("falls back to a general alert for any other failure", () => {
    expect(getNetWorthErrors(new Error("Server Error"))).toEqual({
      fieldErrors: {},
      alert: SAVE_ERROR_ALERT,
    });
  });

  it("tells the user the item no longer exists when an edit gets NOT_FOUND", () => {
    expect(
      getNetWorthErrors(
        new ConvexError({ code: "NOT_FOUND", message: "No s'ha trobat aquest actiu." }),
      ),
    ).toEqual({ fieldErrors: {}, alert: NOT_FOUND_ALERT });
  });
});

// US3.2 AC3 · Edit screens: filling the form from a stored asset or debt.

const USER_ID = "user1" as Id<"users">;

const STORED_ASSET: Doc<"assets"> = {
  _id: "asset1" as Id<"assets">,
  _creationTime: 0,
  userId: USER_ID,
  name: "Compte d'estalvi",
  type: "bankAccount",
  amountCents: 325075,
};

const STORED_DEBT: Doc<"debts"> = {
  _id: "debt1" as Id<"debts">,
  _creationTime: 0,
  userId: USER_ID,
  concept: "Préstec del cotxe",
  amountCents: 450000,
  dueDate: new Date(2027, 5, 30).getTime(),
};

describe("toDueDateInputValue", () => {
  it("writes the local day of a timestamp as YYYY-MM-DD", () => {
    expect(toDueDateInputValue(new Date(2027, 5, 30).getTime())).toBe("2027-06-30");
    expect(toDueDateInputValue(new Date(2027, 0, 5, 18, 30).getTime())).toBe("2027-01-05");
  });

  it("gives back the same day when parsed again", () => {
    const dueDate = new Date(2026, 11, 31).getTime();
    expect(parseDueDateInput(toDueDateInputValue(dueDate))).toBe(dueDate);
  });
});

describe("itemToFields", () => {
  it("fills the asset fields and leaves the due date empty", () => {
    expect(itemToFields({ kind: "asset", asset: STORED_ASSET })).toEqual({
      kind: "asset",
      label: "Compte d'estalvi",
      assetType: "bankAccount",
      amount: "3250,75",
      dueDate: "",
    });
  });

  it("fills the debt fields and leaves the asset type empty", () => {
    expect(itemToFields({ kind: "debt", debt: STORED_DEBT })).toEqual({
      kind: "debt",
      label: "Préstec del cotxe",
      assetType: "",
      amount: "4500,00",
      dueDate: "2027-06-30",
    });
  });

  it("saves the same values when the user changes nothing", () => {
    expect(parseNetWorthFields(itemToFields({ kind: "asset", asset: STORED_ASSET })).request)
      .toEqual({
        kind: "asset",
        args: { name: "Compte d'estalvi", type: "bankAccount", amountCents: 325075 },
      });
    expect(parseNetWorthFields(itemToFields({ kind: "debt", debt: STORED_DEBT })).request)
      .toEqual({
        kind: "debt",
        args: {
          concept: "Préstec del cotxe",
          amountCents: 450000,
          dueDate: STORED_DEBT.dueDate,
        },
      });
  });
});

describe("ASSET_TYPE_LABELS", () => {
  it("has a Catalan label for every asset type the backend accepts", () => {
    for (const type of ASSET_TYPES) {
      expect(ASSET_TYPE_LABELS[type]).toEqual(expect.any(String));
    }
    expect(Object.keys(ASSET_TYPE_LABELS)).toHaveLength(ASSET_TYPES.length);
  });
});
