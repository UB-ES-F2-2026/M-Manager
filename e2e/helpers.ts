import { randomUUID } from "node:crypto";
import { expect, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";

/** Shared helpers for the E2E tests: one file per story, each creating its own data. */

export type TestUser = {
  /** Unique name, as the app shows it: «Ana E2E 1f3a9c02». */
  name: string;
  email: string;
  password: string;
};

const PASSWORD = "Secret123!";

/**
 * A different id on every call, so nothing a test creates clashes with other tests,
 * retries or earlier runs on the same deployment. Do not keep one in a constant here:
 * Playwright runs several files in the same process and they would share it.
 */
export function uniqueId(): string {
  return randomUUID().slice(0, 8);
}

/** Signs up a new user with their own name and email (US1.1) and lands on the home screen. */
export async function signUp(page: Page, firstName: string): Promise<TestUser> {
  const id = uniqueId();
  const user: TestUser = {
    name: `${firstName} E2E ${id}`,
    email: `${firstName.toLowerCase()}.e2e.${id}@e2e.m-manager.test`,
    password: PASSWORD,
  };
  await page.goto("/register");
  await page.getByLabel("Nom").fill(user.name);
  await page.getByLabel("Correu electrònic").fill(user.email);
  await page.getByLabel("Contrasenya", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Crear compte" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Afegir moviment" })).toBeVisible();
  return user;
}

/** A second, independent browser (own cookies and session) with the same phone settings. */
export async function openSecondBrowser(browser: Browser, testInfo: TestInfo): Promise<Page> {
  const { baseURL, locale, timezoneId, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } =
    testInfo.project.use;
  const context = await browser.newContext({
    baseURL,
    locale,
    timezoneId,
    viewport,
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
  });
  return context.newPage();
}

/** `Intl` writes "85,00 €" with a non-breaking space before the euro sign. */
export function euros(amount: string): RegExp {
  return new RegExp(`${amount.replaceAll(".", "\\.")}\\s€`);
}

/** The screen block under the heading `title` («Membres», «Balanços»…). */
export function section(page: Page, title: string): Locator {
  return page.locator("section").filter({ has: page.getByRole("heading", { name: title }) });
}

/** Adds a bank account or cash with a balance (US3.2), typed as «1000», and goes back to the home screen. */
export async function addAccount(
  page: Page,
  name: string,
  amount: string,
  type: "Compte bancari" | "Efectiu" = "Compte bancari",
): Promise<void> {
  await page.goto("/net-worth/new");
  await page.getByLabel("Nom").fill(name);
  await page.getByLabel("Tipus d'actiu").selectOption({ label: type });
  await page.getByLabel("Valor").fill(amount);
  await page.getByRole("button", { name: "Desar actiu" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(accountRow(page, name)).toBeVisible();
}

/** The row of an account in «Actius i deutes» (home screen), with its balance. */
export function accountRow(page: Page, name: string): Locator {
  return section(page, "Actius i deutes").getByRole("link").filter({ hasText: name });
}

/** Both amounts of the blue card on the home screen (US3.3). */
export async function expectNetWorth(page: Page, netWorth: string, liquidity: string): Promise<void> {
  const card = section(page, "Patrimoni net");
  const amountUnder = (title: string) =>
    card.getByRole("heading", { name: title }).locator("xpath=following-sibling::p[1]");
  await expect(amountUnder("Patrimoni net")).toHaveText(euros(netWorth));
  await expect(amountUnder("Liquiditat")).toHaveText(euros(liquidity));
}

/**
 * Picks an account by name in a dropdown. Some dropdowns also show the balance
 * in each option, so the option is found by name and chosen by its value.
 */
export async function chooseAccount(dropdown: Locator, name: string): Promise<void> {
  const option = dropdown.locator("option").filter({ hasText: name });
  await dropdown.selectOption(await option.getAttribute("value"));
}

/** Creates a group (US4.1), leaves the page on its detail and returns the invite code. */
export async function createGroup(page: Page, name: string): Promise<string> {
  await page.goto("/groups/new");
  await page.getByLabel("Nom").fill(name);
  await page.getByRole("button", { name: "Crear grup" }).click();

  await expect(page.getByRole("heading", { name })).toBeVisible();
  const code = page.getByText("Codi del grup").locator("xpath=following-sibling::p");
  return (await code.innerText()).trim();
}

/** Joins a group with its invite code (US4.1) and leaves the page on its detail. */
export async function joinGroup(page: Page, code: string, name: string): Promise<void> {
  await page.goto("/groups/join");
  await page.getByLabel("Codi del grup").fill(code);
  await page.getByRole("button", { name: "Unir-me" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}
