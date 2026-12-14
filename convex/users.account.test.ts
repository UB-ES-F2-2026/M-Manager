/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { exportJWK, exportPKCS8, generateKeyPair } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { INVALID_CREDENTIALS_MESSAGE } from "./lib/validation";
import schema from "./schema";

// US1.3 · El meu compte: change the name and the password.

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

/** Hashing passwords with scrypt is slow, so these tests get more time. */
const SLOW = 30_000;

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

beforeAll(async () => {
  // Convex Auth signs a JWT for every new session, so it needs these keys.
  const keys = await generateKeyPair("RS256", { extractable: true });
  const publicKey = await exportJWK(keys.publicKey);
  vi.stubEnv("JWT_PRIVATE_KEY", await exportPKCS8(keys.privateKey));
  vi.stubEnv("JWKS", JSON.stringify({ keys: [{ use: "sig", ...publicKey }] }));
  vi.stubEnv("CONVEX_SITE_URL", "https://m-manager.test");
});

const ANA = { name: "Ana", email: "ana@example.com", password: "Secret123!" };
const NEW_PASSWORD = "Nova456?";

/** Registers Ana and returns a client signed in as her. */
async function signUpAna(t: TestConvex) {
  await t.action(api.auth.signIn, {
    provider: "password",
    params: { ...ANA, flow: "signUp" },
  });
  const [session] = await t.run((ctx) => ctx.db.query("authSessions").collect());
  return {
    userId: session.userId,
    client: t.withIdentity({ subject: `${session.userId}|${session._id}` }),
  };
}

function signIn(t: TestConvex, password: string) {
  return t.action(api.auth.signIn, {
    provider: "password",
    params: { email: ANA.email, password, flow: "signIn" },
  });
}

async function expectError(promise: Promise<unknown>, code: string, message?: string) {
  const error: unknown = await promise.then(
    () => expect.fail(`Expected ${code}`),
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(ConvexError);
  const data: unknown = (error as { data: unknown }).data;
  const parsed: unknown = typeof data === "string" ? JSON.parse(data) : data;
  expect(parsed).toMatchObject(message === undefined ? { code } : { code, message });
}

describe("US1.3 · users.updateName", () => {
  it("trims and saves the new name; the email does not change", async () => {
    const t = setup();
    const ana = await signUpAna(t);

    await ana.client.mutation(api.users.updateName, { name: "  Anna  " });

    expect(await ana.client.query(api.users.currentUser, {})).toMatchObject({
      name: "Anna",
      email: ANA.email,
    });
  }, SLOW);

  it("shows the new name in the groups without anything else", async () => {
    const t = setup();
    const ana = await signUpAna(t);
    const groupId = await ana.client.mutation(api.groups.create, { name: "Pis" });

    await ana.client.mutation(api.users.updateName, { name: "Anna" });

    const detail = await ana.client.query(api.groups.get, { groupId });
    expect(detail?.members.map((member) => member.name)).toEqual(["Anna"]);
  }, SLOW);

  it("follows the sign-up rules for the name", async () => {
    const t = setup();
    const ana = await signUpAna(t);

    await expectError(
      ana.client.mutation(api.users.updateName, { name: "   " }),
      "INVALID_NAME",
      "El nom és obligatori.",
    );
    await expectError(
      ana.client.mutation(api.users.updateName, { name: "a".repeat(21) }),
      "INVALID_NAME",
      "El nom és massa llarg.",
    );
    expect((await ana.client.query(api.users.currentUser, {}))?.name).toBe("Ana");
  }, SLOW);

  it("requires a signed-in user", async () => {
    const t = setup();

    await expectError(t.mutation(api.users.updateName, { name: "Anna" }), "UNAUTHENTICATED");
  });
});

describe("US1.3 · users.changePassword", () => {
  it("after changing it, only the new password signs in", async () => {
    const t = setup();
    const ana = await signUpAna(t);

    await ana.client.action(api.users.changePassword, {
      currentPassword: ANA.password,
      newPassword: NEW_PASSWORD,
    });

    const withNew = await signIn(t, NEW_PASSWORD);
    expect(withNew.tokens).not.toBeNull();
    await expectError(signIn(t, ANA.password), "INVALID_CREDENTIALS", INVALID_CREDENTIALS_MESSAGE);
  }, SLOW);

  it("with a wrong current password shows the sign-in error and changes nothing", async () => {
    const t = setup();
    const ana = await signUpAna(t);

    await expectError(
      ana.client.action(api.users.changePassword, {
        currentPassword: "Wrong123!",
        newPassword: NEW_PASSWORD,
      }),
      "INVALID_CREDENTIALS",
      INVALID_CREDENTIALS_MESSAGE,
    );

    const withOld = await signIn(t, ANA.password);
    expect(withOld.tokens).not.toBeNull();
  }, SLOW);

  it("requires the new password to follow the sign-up rules", async () => {
    const t = setup();
    const ana = await signUpAna(t);

    for (const newPassword of ["Short1!", "nouppercase1!", "NoDigits!!", "NoSymbol123"]) {
      await expectError(
        ana.client.action(api.users.changePassword, {
          currentPassword: ANA.password,
          newPassword,
        }),
        "INVALID_PASSWORD",
      );
    }

    const withOld = await signIn(t, ANA.password);
    expect(withOld.tokens).not.toBeNull();
  }, SLOW);

  it("requires a signed-in user", async () => {
    const t = setup();

    await expectError(
      t.action(api.users.changePassword, {
        currentPassword: ANA.password,
        newPassword: NEW_PASSWORD,
      }),
      "UNAUTHENTICATED",
    );
  });
});
