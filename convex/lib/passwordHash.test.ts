import { Scrypt } from "lucia";
import { describe, expect, test } from "vitest";
import { hashPassword, verifyPassword } from "./passwordHash";

describe("passwordHash", () => {
  test("accepts the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("Secret123!");
    expect(await verifyPassword("Secret123!", stored)).toBe(true);
    expect(await verifyPassword("Secret123?", stored)).toBe(false);
  });

  test("uses a new salt every time", async () => {
    expect(await hashPassword("Secret123!")).not.toBe(await hashPassword("Secret123!"));
  });

  test("still accepts scrypt hashes from older accounts", async () => {
    const stored = await new Scrypt().hash("Secret123!");
    expect(await verifyPassword("Secret123!", stored)).toBe(true);
    expect(await verifyPassword("Secret123?", stored)).toBe(false);
  });
});
