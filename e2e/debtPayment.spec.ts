import { expect, test, type Page } from "@playwright/test";
import { addAccount, euros, section, signUp } from "./helpers.ts";

/**
 * US3.4: pay a debt from an account, in two payments, until it is paid off.
 * The debt and the account go down together, so net worth never changes.
 */

const DEBT = "Préstec del cotxe";
const BANK = "Compte corrent";
const CASH = "Cartera";

/** Both amounts of the blue card on the home screen (US3.3). */
async function expectNetWorth(page: Page, netWorth: string, liquidity: string): Promise<void> {
  const card = section(page, "Patrimoni net");
  const amountUnder = (title: string) =>
    card.getByRole("heading", { name: title }).locator("xpath=following-sibling::p[1]");
  await expect(amountUnder("Patrimoni net")).toHaveText(euros(netWorth));
  await expect(amountUnder("Liquiditat")).toHaveText(euros(liquidity));
}

/** From the debt, opens the payment form and waits for it: the debt screen has its own «Import pendent». */
async function openPaymentForm(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Registrar un pagament" }).click();
  await expect(page.getByRole("heading", { name: "Registrar un pagament" })).toBeVisible();
}

/** Fills «Registrar un pagament» and sends it. */
async function pay(page: Page, amount: string, accountName: string): Promise<void> {
  await page.getByLabel("Import", { exact: true }).fill(amount);
  // The option also shows the balance, so it is found by name and chosen by its value.
  const account = page.getByLabel("Compte d'origen");
  const option = account.locator("option").filter({ hasText: accountName });
  await account.selectOption(await option.getAttribute("value"));
  await page.getByRole("button", { name: "Registrar el pagament" }).click();
}

test("US3.4 · pay a debt from an account until it is paid off", async ({ page }) => {
  const debtRow = section(page, "Actius i deutes").getByRole("link").filter({ hasText: DEBT });
  const accountRow = (name: string) =>
    section(page, "Actius i deutes").getByRole("link").filter({ hasText: name });

  await test.step("Ana has 1.000 € in the bank, 50 € in cash and a 500 € debt", async () => {
    await signUp(page, "Ana");
    await addAccount(page, BANK, "1000");
    await addAccount(page, CASH, "50", "Efectiu");

    await page.goto("/net-worth/new");
    await page.getByRole("radio", { name: "Deute" }).click();
    await page.getByLabel("Concepte").fill(DEBT);
    await page.getByLabel("Import pendent").fill("500");
    const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    await page.getByLabel("Data de venciment").fill(nextYear.toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Desar deute" }).click();

    await expect(debtRow).toContainText(euros("500,00"));
    await expect(debtRow).toContainText("0 % pagat");
    await expectNetWorth(page, "550,00", "1.050,00");
  });

  await test.step("a payment above the debt or the balance is not saved", async () => {
    await debtRow.click();
    await openPaymentForm(page);

    await pay(page, "600", BANK);
    await expect(page.getByRole("alert")).toContainText(/supera el que queda per pagar \(500,00\s€\)/);

    await pay(page, "200", CASH);
    await expect(page.getByRole("alert")).toContainText(/No hi ha prou saldo a Cartera \(50,00\s€\)/);
  });

  await test.step("paying 200 € fills 40 % of the bar and adds the payment to the history", async () => {
    await pay(page, "200", BANK);

    await expect(page.getByRole("heading", { name: "Editar deute" })).toBeVisible();
    await expect(page.getByText(/Queden 300,00\s€ · 40 %/)).toBeVisible();
    await expect(page.getByText(/Pagat 200,00\s€ de 500,00\s€/)).toBeVisible();
    await expect(page.getByRole("progressbar", { name: `Pagat de ${DEBT}` })).toHaveAttribute(
      "aria-valuenow",
      "40",
    );
    const payments = page.getByRole("region", { name: "Pagaments" }).getByRole("listitem");
    await expect(payments).toHaveCount(1);
    await expect(payments).toContainText(BANK);
    await expect(payments).toContainText(euros("200,00"));
  });

  await test.step("the debt and the account go down, and net worth stays the same", async () => {
    await page.goto("/");
    await expect(debtRow).toContainText(euros("300,00"));
    await expect(accountRow(BANK)).toContainText(euros("800,00"));
    await expect(accountRow(CASH)).toContainText(euros("50,00"));
    await expectNetWorth(page, "550,00", "850,00");
  });

  await test.step("paying the remaining 300 € pays the debt off", async () => {
    await debtRow.click();
    await openPaymentForm(page);
    await page.getByLabel("Import", { exact: true }).fill("300");
    await expect(page.getByText("Amb aquest pagament el deute quedarà liquidat.")).toBeVisible();
    await pay(page, "300", BANK);

    await expect(page.getByText(/^Liquidat el /)).toBeVisible();
    await expect(page.getByRole("progressbar", { name: `Pagat de ${DEBT}` })).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
    await expect(page.getByRole("link", { name: "Registrar un pagament" })).toBeHidden();
  });

  await test.step("the debt moves from «Actius i deutes» to «Deutes liquidats»", async () => {
    await page.goto("/");
    const paidOff = section(page, "Deutes liquidats").getByRole("link").filter({ hasText: DEBT });
    await expect(paidOff).toContainText("Liquidat el");
    await expect(paidOff).toContainText(euros("500,00"));
    await expect(debtRow).toHaveCount(0);
    await expect(accountRow(BANK)).toContainText(euros("500,00"));
    await expectNetWorth(page, "550,00", "550,00");
  });
});
