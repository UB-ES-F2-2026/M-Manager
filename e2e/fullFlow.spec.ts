import { expect, test } from "@playwright/test";
import { euros, openSecondBrowser, section, signUp, uniqueId } from "./helpers.ts";

/**
 * Full journey of two real users in two browsers, against a real Convex backend:
 * sign up (US1.1) → add an expense (US2.1) → budget at 85 % with the warning (US3.1)
 * → create a group and join it with the code (US4.1) → shared expense (US4.2)
 * → balances and «Saldar deute» (US4.3), with both screens updating live.
 */

test("sign up, expense, budget, group and settle up", async ({ page, browser }, testInfo) => {
  const groupName = `Viatge E2E ${uniqueId()}`;

  const ana = await test.step("US1.1 · Ana creates her account and lands on the home screen", () =>
    signUp(page, "Ana"));

  await test.step("US2.1 · Ana adds an 85 € restaurant expense", async () => {
    await page.getByRole("link", { name: "Afegir moviment" }).click();
    await expect(page.getByRole("heading", { name: "Nou moviment" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Despesa" })).toHaveAttribute("aria-checked", "true");
    await page.getByLabel("Import").fill("85");
    await page.getByLabel("Categoria").selectOption({ label: "Restaurants" });
    await page.getByLabel("Concepte").fill("Sopar d'aniversari");
    await page.getByRole("button", { name: "Desar moviment" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Sopar d'aniversari")).toBeVisible();
  });

  await test.step("US3.1 · a 100 € budget shows 85 %, the amber bar and the 80 % warning", async () => {
    await page.goto("/budgets/new");
    await page.getByLabel("Categoria").selectOption({ label: "Restaurants" });
    await page.getByLabel("Límit mensual").fill("100");
    await page.getByRole("button", { name: "Desar pressupost" }).click();

    await expect(page).toHaveURL(/\/budgets$/);
    const bar = page.getByRole("progressbar", { name: "Pressupost de Restaurants" });
    await expect(bar).toHaveAttribute("aria-valuetext", "85%");
    await expect(bar.locator("div")).toHaveClass(/bg-strength-3/);
    await expect(page.getByText("Has arribat al 80% del pressupost.")).toBeVisible();
    await expect(page.getByText(/85,00\s€ \/ 100,00\s€/)).toBeVisible();

    // The same budget appears in the «Pressupostos» section of the home screen.
    await page.goto("/");
    await expect(page.getByRole("progressbar", { name: "Pressupost de Restaurants" })).toHaveAttribute(
      "aria-valuetext",
      "85%",
    );
  });

  let groupCode = "";
  await test.step("US4.1 · Ana creates a group and gets its invite code", async () => {
    await page.goto("/groups");
    // The empty list repeats the link; the main button is the first one.
    await page.getByRole("link", { name: "Crear un grup" }).first().click();
    await page.getByLabel("Nom").fill(groupName);
    await page.getByRole("button", { name: "Crear grup" }).click();

    await expect(page.getByRole("heading", { name: groupName })).toBeVisible();
    groupCode = (await page.getByText("Codi del grup").locator("xpath=following-sibling::p").innerText()).trim();
    expect(groupCode).toMatch(/^[A-Z0-9]{6}$/);
  });

  const bert = await openSecondBrowser(browser, testInfo);

  const bertUser = await test.step("US4.1 · Bert signs up in another browser and joins with the code", async () => {
    const user = await signUp(bert, "Bert");
    await bert.goto("/groups/join");
    await bert.getByLabel("Codi del grup").fill(groupCode);
    await bert.getByRole("button", { name: "Unir-me" }).click();

    await expect(bert.getByRole("heading", { name: groupName })).toBeVisible();
    // Ana's screen shows the new member without reloading (Convex reactive query).
    await expect(section(page, "Membres").getByText(user.name, { exact: true })).toBeVisible();
    return user;
  });

  await test.step("US4.2 · Ana pays a 60 € dinner split equally between both", async () => {
    await page.getByRole("link", { name: "Afegir despesa" }).click();
    await page.getByLabel("Concepte").fill("Sopar del grup");
    await page.getByLabel("Import").fill("60");
    await expect(page.getByRole("radio", { name: "Igual" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Desar despesa" }).click();

    await expect(page.getByRole("heading", { name: groupName })).toBeVisible();
    await expect(page.getByText("Sopar del grup")).toBeVisible();
  });

  await test.step("US4.3 · both see who owes whom: «Bert paga a Ana 30,00 €»", async () => {
    for (const screen of [page, bert]) {
      const card = screen.getByRole("listitem").filter({ hasText: `${bertUser.name} paga a ${ana.name}` });
      await expect(card).toContainText(euros("30,00"));
      const balances = section(screen, "Balanços");
      await expect(balances.getByRole("listitem").filter({ hasText: ana.name })).toContainText("Li deuen");
      await expect(balances.getByRole("listitem").filter({ hasText: bertUser.name })).toContainText("Deu");
    }
  });

  await test.step("US4.3 · Bert settles the debt and both screens show everyone even", async () => {
    await bert.getByRole("button", { name: "Saldar deute" }).click();
    const dialog = bert.getByRole("alertdialog", { name: "Saldar deute" });
    await expect(dialog).toContainText(`Es registrarà que ${bertUser.name} ha pagat`);
    await dialog.getByRole("button", { name: "Confirmar pagament" }).click();
    await expect(dialog).toBeHidden();

    for (const screen of [bert, page]) {
      await expect(screen.getByText("No hi ha deutes pendents.")).toBeVisible();
      const balances = section(screen, "Balanços");
      await expect(balances.getByText("En pau")).toHaveCount(2);
      // Settling records a payment; the expense history stays as it was.
      await expect(screen.getByText("Sopar del grup")).toBeVisible();
    }
  });

  await bert.context().close();
});
