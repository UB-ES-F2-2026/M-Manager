import { expect, test, type Page } from "@playwright/test";
import { accountRow, addAccount, chooseAccount, euros, signUp } from "./helpers.ts";

/**
 * US3.5: an expense lowers the balance of its account, the history filters by
 * account, and an account can only be closed once its balance is 0. A closed
 * account is no longer offered, but its movements stay in the history.
 */

const BANK = "Compte corrent";
const CASH = "Cartera";

/** Fills «Nou moviment» with an expense from an account and sends it. */
async function submitExpense(
  page: Page,
  expense: { amount: string; concept: string; account: string },
): Promise<void> {
  await page.goto("/transactions/new");
  await page.getByLabel("Import").fill(expense.amount);
  await chooseAccount(page.getByLabel("Compte", { exact: true }), expense.account);
  await page.getByLabel("Categoria").selectOption({ label: "Supermercat" });
  await page.getByLabel("Concepte").fill(expense.concept);
  await page.getByRole("button", { name: "Desar moviment" }).click();
}

/** Opens «Editar actiu» of an account from the home screen. */
async function openAccount(page: Page, name: string): Promise<void> {
  await page.goto("/");
  await accountRow(page, name).click();
  await expect(page.getByRole("heading", { name: "Editar actiu" })).toBeVisible();
}

test("US3.5 · spend from an account, filter by it and close it at 0 €", async ({ page }) => {
  const historyRow = (concept: string) => page.getByRole("link").filter({ hasText: concept });

  await test.step("Ana has 100 € in the bank and 20 € in cash", async () => {
    await signUp(page, "Ana");
    await addAccount(page, BANK, "100");
    await addAccount(page, CASH, "20", "Efectiu");
  });

  await test.step("an expense lowers the balance of its account only", async () => {
    await submitExpense(page, { amount: "30", concept: "Compra setmanal", account: BANK });
    await expect(page).toHaveURL(/\/$/);
    await expect(accountRow(page, BANK)).toContainText(euros("70,00"));
    await expect(accountRow(page, CASH)).toContainText(euros("20,00"));
  });

  await test.step("an expense above the balance is not saved", async () => {
    await submitExpense(page, { amount: "500", concept: "Compra massa gran", account: BANK });
    await expect(page.getByRole("alert")).toContainText(
      /No hi ha prou saldo a Compte corrent \(70,00\s€\)/,
    );
    await page.goto("/");
    await expect(accountRow(page, BANK)).toContainText(euros("70,00"));
  });

  await test.step("the «Compte» filter shows only the movements of that account", async () => {
    await submitExpense(page, { amount: "5", concept: "Pa i llet", account: CASH });
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/transactions");
    await expect(historyRow("Compra setmanal")).toContainText(BANK);
    await expect(historyRow("Pa i llet")).toContainText(CASH);
    await expect(historyRow("Compra massa gran")).toHaveCount(0);

    await chooseAccount(page.getByLabel("Compte", { exact: true }), BANK);
    await expect(historyRow("Pa i llet")).toHaveCount(0);
    await expect(historyRow("Compra setmanal")).toBeVisible();
  });

  await test.step("an account with money cannot be closed", async () => {
    await openAccount(page, BANK);
    await expect(page.getByRole("button", { name: "Tancar el compte" })).toBeDisabled();
    await expect(
      page.getByText(/Només es pot tancar un compte amb saldo 0\. Ara hi tens 70,00\s€\./),
    ).toBeVisible();
  });

  await test.step("once the balance is 0 €, Ana closes it", async () => {
    await submitExpense(page, { amount: "70", concept: "Regal de Nadal", account: BANK });
    await expect(page).toHaveURL(/\/$/);
    await expect(accountRow(page, BANK)).toContainText(/(^|\D)0,00\s€/);

    await openAccount(page, BANK);
    await page.getByRole("button", { name: "Tancar el compte" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Vols tancar aquest compte?" });
    await dialog.getByRole("button", { name: "Tancar el compte" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(accountRow(page, CASH)).toBeVisible();
    await expect(accountRow(page, BANK)).toHaveCount(0);
  });

  await test.step("the closed account is not offered for new movements", async () => {
    await page.goto("/transactions/new");
    const options = page.getByLabel("Compte", { exact: true }).locator("option");
    await expect(options.filter({ hasText: CASH })).toHaveCount(1);
    await expect(options.filter({ hasText: BANK })).toHaveCount(0);
  });

  await test.step("its movements stay in the history as «(tancat)»", async () => {
    await page.goto("/transactions");
    await chooseAccount(page.getByLabel("Compte", { exact: true }), `${BANK} (tancat)`);
    await expect(historyRow("Pa i llet")).toHaveCount(0);
    await expect(historyRow("Compra setmanal")).toContainText(`${BANK} (tancat)`);
    await expect(historyRow("Regal de Nadal")).toContainText(`${BANK} (tancat)`);
  });
});
