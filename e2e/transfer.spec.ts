import { expect, test, type Page } from "@playwright/test";
import {
  accountRow,
  addAccount,
  chooseAccount,
  euros,
  expectNetWorth,
  section,
  signUp,
} from "./helpers.ts";

/**
 * US3.6: move money between two of the user's own accounts, then edit and
 * delete the transfer. Only the two balances change: net worth, liquidity and
 * «Estalvi del mes» stay the same the whole time.
 */

const BANK = "Compte corrent";
const SAVINGS = "Compte d'estalvi";

/** Checks both balances on the home screen, and that nothing else has moved. */
async function expectBalances(page: Page, bank: string, savings: string): Promise<void> {
  await page.goto("/");
  await expect(accountRow(page, BANK)).toContainText(euros(bank));
  await expect(accountRow(page, SAVINGS)).toContainText(euros(savings));
  await expectNetWorth(page, "1.050,00", "1.050,00");
  await expect(section(page, "Estalvi del mes").getByText(/^0,00\s€$/)).toBeVisible();
}

test("US3.6 · transfer between accounts, edit it and delete it", async ({ page }) => {
  const transferLink = page.getByRole("link", { name: "Transferir entre comptes" });
  const historyRow = page.getByRole("link").filter({ hasText: `${BANK} → ${SAVINGS}` });

  await test.step("«Transferir entre comptes» only appears with two accounts", async () => {
    await signUp(page, "Ana");
    await addAccount(page, BANK, "1000");
    await expect(transferLink).toHaveCount(0);
    await addAccount(page, SAVINGS, "50");
    await expect(transferLink).toBeVisible();
    await expectBalances(page, "1.000,00", "50,00");
  });

  await test.step("the same account twice or too much money is not saved", async () => {
    await transferLink.click();
    await expect(page.getByRole("heading", { name: "Transferir entre comptes" })).toBeVisible();

    await chooseAccount(page.getByLabel("Des de"), BANK);
    await chooseAccount(page.getByLabel("Cap a"), BANK);
    await page.getByLabel("Import").fill("300");
    await page.getByRole("button", { name: "Desar transferència" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "El compte d'origen i el de destí han de ser diferents.",
    );

    await chooseAccount(page.getByLabel("Cap a"), SAVINGS);
    await page.getByLabel("Import").fill("2000");
    await page.getByRole("button", { name: "Desar transferència" }).click();
    await expect(page.getByRole("alert")).toContainText(
      /No hi ha prou saldo a Compte corrent \(1\.000,00\s€\)/,
    );
  });

  await test.step("300 € go from one account to the other", async () => {
    await page.getByLabel("Import").fill("300");
    await page.getByLabel("Concepte").fill("Estalvi de desembre");
    await page.getByRole("button", { name: "Desar transferència" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expectBalances(page, "700,00", "350,00");
  });

  await test.step("the history shows the transfer, without a sign", async () => {
    await page.goto("/transactions");
    await expect(historyRow).toHaveCount(1);
    await expect(historyRow).toContainText("Estalvi de desembre");
    await expect(historyRow.getByText(/^300,00\s€$/)).toBeVisible();
  });

  await test.step("editing it to 100 € recalculates both balances", async () => {
    await historyRow.click();
    await expect(page.getByRole("heading", { name: "Editar transferència" })).toBeVisible();
    await page.getByLabel("Import").fill("100");
    await page.getByRole("button", { name: "Desar canvis" }).click();

    await expect(page).toHaveURL(/\/transactions$/);
    await expect(historyRow.getByText(/^100,00\s€$/)).toBeVisible();
    await expectBalances(page, "900,00", "150,00");
  });

  await test.step("deleting it gives both accounts their balance back", async () => {
    await page.goto("/transactions");
    await historyRow.click();
    await page.getByRole("button", { name: "Eliminar transferència" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Vols eliminar aquesta transferència?" });
    await dialog.getByRole("button", { name: "Eliminar" }).click();

    await expect(page.getByText("Encara no tens moviments")).toBeVisible();
    await expectBalances(page, "1.000,00", "50,00");
  });
});
