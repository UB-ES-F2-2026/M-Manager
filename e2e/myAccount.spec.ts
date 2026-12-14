import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers.ts";

/**
 * US1.3: «El meu compte». Ana changes her name and password, signs out and back
 * in with the new password, and finally deletes her account.
 */

const NEW_PASSWORD = "Nova4567?";

async function logIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel("Correu electrònic").fill(email);
  await page.getByLabel("Contrasenya", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Inicia sessió" }).click();
}

test("US1.3 · change name and password, sign out and delete the account", async ({ page }) => {
  const loginError = page
    .getByRole("alert")
    .filter({ hasText: "Correu electrònic o contrasenya incorrectes" });

  const ana = await test.step("Ana signs up and opens «El meu compte»", async () => {
    const user = await signUp(page, "Ana");
    await page.getByRole("link", { name: "El meu compte" }).click();
    await expect(page.getByRole("heading", { name: "El meu compte" })).toBeVisible();
    await expect(page.getByLabel("Correu electrònic")).toHaveValue(user.email);
    await expect(page.getByLabel("Correu electrònic")).toBeDisabled();
    return user;
  });

  await test.step("the new name shows on the home screen", async () => {
    await page.getByLabel("Nom").fill("Mariona Puig");
    await page.getByRole("button", { name: "Desar el nom" }).click();
    await expect(page.getByText("Nom actualitzat.")).toBeVisible();

    await page.getByRole("link", { name: "← Tornar" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Mariona");
  });

  await test.step("the password only changes with the right current one", async () => {
    await page.goto("/account");
    await page.getByLabel("Contrasenya actual").fill("Incorrecta1!");
    await page.getByLabel("Contrasenya nova").fill(NEW_PASSWORD);
    const submit = page.getByRole("button", { name: "Canviar la contrasenya" });
    await submit.click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByText("Contrasenya actualitzada.")).toHaveCount(0);

    await page.getByLabel("Contrasenya actual").fill(ana.password);
    await submit.click();
    await expect(page.getByText("Contrasenya actualitzada.")).toBeVisible();
  });

  await test.step("after signing out, only the new password works", async () => {
    await page.getByRole("button", { name: "Tancar sessió" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await logIn(page, ana.email, ana.password);
    await expect(loginError).toBeVisible();
    await logIn(page, ana.email, NEW_PASSWORD);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Mariona");
  });

  await test.step("deleting the account asks for the password", async () => {
    await page.goto("/account");
    await page.getByRole("button", { name: "Eliminar el compte" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Eliminar el compte" });
    const confirm = dialog.getByRole("button", { name: "Eliminar el compte" });

    await dialog.getByLabel("Contrasenya", { exact: true }).fill(ana.password);
    await confirm.click();
    await expect(dialog.getByRole("alert")).toBeVisible();

    await dialog.getByLabel("Contrasenya", { exact: true }).fill(NEW_PASSWORD);
    await confirm.click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("El teu compte s'ha eliminat.")).toBeVisible();
  });

  await test.step("the deleted account can no longer sign in", async () => {
    await logIn(page, ana.email, NEW_PASSWORD);
    await expect(loginError).toBeVisible();
  });
});
