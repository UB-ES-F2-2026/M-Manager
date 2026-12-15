import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  accountLabel,
  defaultAccountChoice,
  lastUsedAccountId,
  NO_ACCOUNT,
  selectAccountOptions,
  selectHistoryAccounts,
} from "./accountOptions";

function asset(
  id: string,
  type: Doc<"assets">["type"],
  amountCents: number,
  closedAt?: number,
): Doc<"assets"> {
  return {
    _id: id as Id<"assets">,
    _creationTime: 0,
    userId: "user-1" as Id<"users">,
    name: id,
    type,
    amountCents,
    ...(closedAt === undefined ? {} : { closedAt }),
  } as Doc<"assets">;
}

const BANK = asset("Compte nòmina", "bankAccount", 100000);
const CASH = asset("Efectiu", "cash", 5000);
const OLD = asset("Compte antic", "bankAccount", 0, 1);
const HOUSE = asset("Pis", "realEstate", 20000000);

describe("accountLabel", () => {
  it("adds «(tancat)» to closed accounts", () => {
    expect(accountLabel(BANK)).toBe("Compte nòmina");
    expect(accountLabel(OLD)).toBe("Compte antic (tancat)");
  });
});

describe("selectAccountOptions", () => {
  it("keeps open bank accounts and cash only", () => {
    expect(selectAccountOptions([BANK, HOUSE, OLD, CASH])).toEqual([
      { id: BANK._id, name: "Compte nòmina", label: "Compte nòmina", balanceCents: 100000 },
      { id: CASH._id, name: "Efectiu", label: "Efectiu", balanceCents: 5000 },
    ]);
  });

  it("keeps the closed account of the movement being edited", () => {
    expect(selectAccountOptions([BANK, OLD], OLD._id).map((option) => option.label)).toEqual([
      "Compte nòmina",
      "Compte antic (tancat)",
    ]);
  });
});

describe("selectAccountOptions · every form (#279)", () => {
  const OTHER_OLD = asset("Efectiu antic", "cash", 0, 2);

  it("keeps both closed accounts of a transfer being edited", () => {
    expect(
      selectAccountOptions([BANK, OLD, OTHER_OLD], OLD._id, OTHER_OLD._id).map(
        (option) => option.label,
      ),
    ).toEqual(["Compte nòmina", "Compte antic (tancat)", "Efectiu antic (tancat)"]);
  });

  it("ignores missing ids, as when the movement has no account", () => {
    expect(selectAccountOptions([BANK, OLD], undefined).map((option) => option.id)).toEqual([
      BANK._id,
    ]);
  });

  it("keeps the plain name for messages, also for a closed account", () => {
    expect(selectAccountOptions([OLD], OLD._id)[0]).toMatchObject({
      name: "Compte antic",
      label: "Compte antic (tancat)",
    });
  });
});

describe("defaultAccountChoice", () => {
  it("starts at the first open account, or «Sense compte» with none", () => {
    expect(defaultAccountChoice(selectAccountOptions([OLD, CASH, BANK]))).toBe(CASH._id);
    expect(defaultAccountChoice(selectAccountOptions([OLD]))).toBe(NO_ACCOUNT);
  });
});

describe("selectHistoryAccounts", () => {
  it("keeps every bank account and cash, also the closed ones", () => {
    expect(selectHistoryAccounts([BANK, HOUSE, OLD, CASH]).map((option) => option.label)).toEqual([
      "Compte nòmina",
      "Compte antic (tancat)",
      "Efectiu",
    ]);
  });
});

describe("lastUsedAccountId", () => {
  const options = selectAccountOptions([BANK, CASH, OLD]);

  it("returns the account of the movement added last", () => {
    expect(
      lastUsedAccountId(
        [
          { _creationTime: 3 },
          { _creationTime: 2, accountId: CASH._id },
          { _creationTime: 1, accountId: BANK._id },
        ],
        options,
      ),
    ).toBe(CASH._id);
  });

  it("returns «Sense compte» with no movements from an account or a closed one", () => {
    expect(lastUsedAccountId([], options)).toBe("");
    expect(lastUsedAccountId([{ _creationTime: 1 }], options)).toBe("");
    expect(lastUsedAccountId([{ _creationTime: 1, accountId: OLD._id }], options)).toBe("");
  });
});
