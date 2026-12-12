import { describe, expect, it } from "vitest";
import { accountHistoryPath, HISTORY_ACCOUNT_PARAM } from "./accountHistoryPath";

describe("accountHistoryPath", () => {
  it("opens the history filtered by the account", () => {
    const url = new URL(accountHistoryPath("k17abc"), "https://example.test");
    expect(url.pathname).toBe("/transactions");
    expect(url.searchParams.get(HISTORY_ACCOUNT_PARAM)).toBe("k17abc");
  });
});
