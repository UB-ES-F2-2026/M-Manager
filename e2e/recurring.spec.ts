import { expect, test } from "@playwright/test";
import { euros, signUp } from "./helpers.ts";

/**
 * US2.6: a recurring expense is created, edited, paused, resumed and finished.
 * The movement already in the history keeps its own amount the whole time.
 */

const CONCEPT = "Gimnàs";

test("US2.6 · edit, pause, resume and finish a recurring payment", async ({ page }) => {
  /** The payment inside «Actius», «Pausats» or «Finalitzats». */
  const paymentIn = (group: string) =>
    page.getByRole("region", { name: group }).getByRole("listitem").filter({ hasText: CONCEPT });
  const historyRow = (concept: string) => page.getByRole("link").filter({ hasText: concept });

  await test.step("Ana adds a monthly expense and a one-off one", async () => {
    await signUp(page, "Ana");
    for (const expense of [
      { concept: "Cafè", amount: "2", isRecurring: false },
      { concept: CONCEPT, amount: "30", isRecurring: true },
    ]) {
      await page.goto("/transactions/new");
      await page.getByLabel("Import").fill(expense.amount);
      await page.getByLabel("Categoria").selectOption({ label: "Oci" });
      await page.getByLabel("Concepte").fill(expense.concept);
      if (expense.isRecurring) {
        await page
          .getByRole("radiogroup", { name: "Moviment recurrent" })
          .getByRole("radio", { name: "Sí" })
          .click();
        await page.getByLabel("Freqüència").selectOption({ label: "Mensual" });
        await page.getByLabel("Dia de cobrament/pagament").fill("5");
      }
      await page.getByRole("button", { name: "Desar moviment" }).click();
      await expect(page).toHaveURL(/\/$/);
    }
  });

  await test.step("it is listed under «Actius» with its day and amount", async () => {
    await page.goto("/recurring");
    await expect(paymentIn("Actius")).toContainText("Mensual, dia 5");
    await expect(paymentIn("Actius")).toContainText(euros("30,00"));
    await expect(page.getByText("Cafè")).toHaveCount(0);
  });

  await test.step("the history can show only recurring or only one-off movements", async () => {
    await page.goto("/transactions");
    await expect(historyRow(CONCEPT)).toContainText("Recurrent");

    const kind = page.getByLabel("Tipus de moviment");
    await kind.selectOption({ label: "Només recurrents" });
    await expect(historyRow("Cafè")).toHaveCount(0);
    await expect(historyRow(CONCEPT)).toBeVisible();

    await kind.selectOption({ label: "Només puntuals" });
    await expect(historyRow(CONCEPT)).toHaveCount(0);
    await expect(historyRow("Cafè")).toBeVisible();
  });

  await test.step("editing it changes the payment, not the movement already saved", async () => {
    await page.goto("/recurring");
    await paymentIn("Actius").getByRole("link").click();
    await expect(page.getByRole("heading", { name: "Editar el recurrent" })).toBeVisible();
    await page.getByLabel("Import").fill("35");
    await page.getByLabel("Dia de cobrament/pagament").fill("10");
    await page.getByRole("button", { name: "Desar canvis" }).click();

    await expect(page).toHaveURL(/\/recurring$/);
    await expect(paymentIn("Actius")).toContainText("Mensual, dia 10");
    await expect(paymentIn("Actius")).toContainText(euros("35,00"));

    await page.goto("/transactions");
    await expect(historyRow(CONCEPT)).toContainText(euros("30,00"));
  });

  await test.step("Ana pauses it and resumes it", async () => {
    await page.goto("/recurring");
    await paymentIn("Actius").getByRole("link").click();
    await page.getByRole("button", { name: "Pausar" }).click();
    await expect(page.getByRole("button", { name: "Reprendre" })).toBeVisible();

    await page.goto("/recurring");
    await expect(paymentIn("Pausats")).toContainText("Pausat");
    await expect(paymentIn("Actius")).toHaveCount(0);

    await paymentIn("Pausats").getByRole("link").click();
    await page.getByRole("button", { name: "Reprendre" }).click();
    await expect(page.getByRole("button", { name: "Pausar" })).toBeVisible();
  });

  await test.step("once finished it cannot be edited, and its movement stays", async () => {
    await page.getByRole("button", { name: "Finalitzar el recurrent" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Vols finalitzar aquest recurrent?" });
    await dialog.getByRole("button", { name: "Finalitzar" }).click();
    await expect(page.getByText(/Aquest recurrent està finalitzat/)).toBeVisible();

    await page.goto("/recurring");
    await expect(paymentIn("Finalitzats")).toContainText("Finalitzat");
    await expect(paymentIn("Finalitzats").getByRole("link")).toHaveCount(0);
    await expect(paymentIn("Actius")).toHaveCount(0);

    await page.goto("/transactions");
    await expect(historyRow(CONCEPT)).toContainText(euros("30,00"));
  });
});
