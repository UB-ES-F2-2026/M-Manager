import { expect, test } from "@playwright/test";
import {
  accountRow,
  addAccount,
  chooseAccount,
  createGroup,
  euros,
  joinGroup,
  openSecondBrowser,
  section,
  signUp,
  uniqueId,
} from "./helpers.ts";

/**
 * US4.5: Bert settles a group debt from one of his accounts and Ana confirms
 * which account the money arrived at. His balance goes down when he pays;
 * hers only goes up once she confirms.
 */

const ANA_BANK = "Banc d'Ana";
const BERT_BANK = "Banc de Bert";
const BERT_CASH = "Cartera de Bert";

test("US4.5 · settle a group debt from an account and confirm it was received", async ({
  page,
  browser,
}, testInfo) => {
  const groupName = `Pis E2E ${uniqueId()}`;
  const bert = await openSecondBrowser(browser, testInfo);

  const { bertUser, groupUrl } = await test.step("Bert owes Ana 30 € in a group", async () => {
    const ana = await signUp(page, "Ana");
    await addAccount(page, ANA_BANK, "1000");
    const bertUser = await signUp(bert, "Bert");
    await addAccount(bert, BERT_BANK, "100");
    await addAccount(bert, BERT_CASH, "10", "Efectiu");

    const code = await createGroup(page, groupName);
    const groupUrl = page.url();
    await joinGroup(bert, code, groupName);
    await expect(section(page, "Membres").getByText(bertUser.name, { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Afegir despesa" }).click();
    await expect(page.getByLabel("Concepte")).toBeVisible();
    await page.getByLabel("Concepte").fill("Compra del pis");
    await page.getByLabel("Import").fill("60");
    await page.getByRole("button", { name: "Desar despesa" }).click();

    for (const screen of [page, bert]) {
      const card = section(screen, "Per saldar").getByRole("listitem");
      await expect(card).toContainText(`${bertUser.name} paga a ${ana.name}`);
      await expect(card).toContainText(euros("30,00"));
    }
    return { bertUser, groupUrl };
  });

  await test.step("Ana is not the debtor: she is not asked «Pagat des de»", async () => {
    await page.getByRole("button", { name: "Saldar deute" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Saldar deute" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Pagat des de")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel·lar" }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step("an account without enough balance cannot pay, and nothing is settled", async () => {
    await bert.getByRole("button", { name: "Saldar deute" }).click();
    const dialog = bert.getByRole("alertdialog", { name: "Saldar deute" });
    await chooseAccount(dialog.getByLabel("Pagat des de"), BERT_CASH);
    await dialog.getByRole("button", { name: "Confirmar pagament" }).click();

    await expect(dialog.getByRole("alert")).toContainText(
      /No hi ha prou saldo a Cartera de Bert \(10,00\s€\)/,
    );
    await expect(section(page, "Per saldar")).toContainText(euros("30,00"));
  });

  await test.step("Bert pays from his bank account and the debt is settled", async () => {
    const dialog = bert.getByRole("alertdialog", { name: "Saldar deute" });
    await chooseAccount(dialog.getByLabel("Pagat des de"), BERT_BANK);
    await dialog.getByRole("button", { name: "Confirmar pagament" }).click();
    await expect(dialog).toBeHidden();

    for (const screen of [bert, page]) {
      await expect(screen.getByText("No hi ha deutes pendents.")).toBeVisible();
      await expect(section(screen, "Balanços").getByText("En pau")).toHaveCount(2);
    }
  });

  await test.step("only Ana sees «Pagaments per confirmar»", async () => {
    const pending = section(page, "Pagaments per confirmar").getByRole("listitem");
    await expect(pending).toContainText(`${bertUser.name} t'ha pagat`);
    await expect(pending).toContainText(euros("30,00"));
    await expect(bert.getByRole("heading", { name: "Pagaments per confirmar" })).toHaveCount(0);
  });

  await test.step("Bert's account went down; Ana's waits for her confirmation", async () => {
    await bert.goto("/");
    await expect(accountRow(bert, BERT_BANK)).toContainText(euros("70,00"));
    await expect(accountRow(bert, BERT_CASH)).toContainText(euros("10,00"));
    await page.goto("/");
    await expect(accountRow(page, ANA_BANK)).toContainText(euros("1.000,00"));
  });

  await test.step("Ana confirms «Rebut a» and her account goes up", async () => {
    await page.goto(groupUrl);
    await section(page, "Pagaments per confirmar")
      .getByRole("button", { name: "Confirmar recepció" })
      .click();
    const dialog = page.getByRole("alertdialog", { name: "Confirmar recepció" });
    await chooseAccount(dialog.getByLabel("Rebut a"), ANA_BANK);
    await dialog.getByRole("button", { name: "Confirmar recepció" }).click();
    await expect(page.getByRole("heading", { name: "Pagaments per confirmar" })).toHaveCount(0);

    await page.goto("/");
    await expect(accountRow(page, ANA_BANK)).toContainText(euros("1.030,00"));
    await expect(accountRow(bert, BERT_BANK)).toContainText(euros("70,00"));
  });

  await bert.context().close();
});
