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
  await expect(section(page, "Actius i deutes").getByRole("link").filter({ hasText: name })).toBeVisible();
}
