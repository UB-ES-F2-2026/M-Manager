import { describe, expect, it } from "vitest";
import { transferEditPath } from "./transferEditPath";

describe("transferEditPath", () => {
  it("points a transfer to its edit screen", () => {
    expect(transferEditPath("k17abc")).toBe("/transfers/k17abc/edit");
  });
});
