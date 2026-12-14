import { expect, test } from "@playwright/test";
import { createGroup, joinGroup, openSecondBrowser, section, signUp, uniqueId } from "./helpers.ts";

/**
 * US4.4: nobody leaves or closes a group with money pending. Once even, Bert
 * leaves and Ana, the Admin, closes the group, which becomes read-only.
 */

test("US4.4 · settle up, leave the group and close it", async ({ page, browser }, testInfo) => {
  const groupName = `Pis E2E ${uniqueId()}`;
  const bert = await openSecondBrowser(browser, testInfo);
  const closeButton = page.getByRole("button", { name: "Tancar el grup" });
  const leaveButton = bert.getByRole("button", { name: "Sortir del grup" });

  const { code, bertUser } = await test.step("Ana and Bert share a group", async () => {
    await signUp(page, "Ana");
    const user = await signUp(bert, "Bert");
    const groupCode = await createGroup(page, groupName);
    await joinGroup(bert, groupCode, groupName);
    return { code: groupCode, bertUser: user };
  });

  await test.step("with a debt pending, Ana cannot close it and Bert cannot leave", async () => {
    await page.getByRole("link", { name: "Afegir despesa" }).click();
    await page.getByLabel("Concepte").fill("Compra del pis");
    await page.getByLabel("Import").fill("60");
    await page.getByRole("button", { name: "Desar despesa" }).click();

    await expect(page.getByText("Encara hi ha deutes pendents.")).toBeVisible();
    await expect(closeButton).toBeDisabled();
    await expect(bert.getByText("Encara tens un saldo pendent en aquest grup.")).toBeVisible();
    await expect(leaveButton).toBeDisabled();
  });

  await test.step("Bert settles his debt, which enables both buttons", async () => {
    await bert.getByRole("button", { name: "Saldar deute" }).click();
    const dialog = bert.getByRole("alertdialog", { name: "Saldar deute" });
    await dialog.getByRole("button", { name: "Confirmar pagament" }).click();
    await expect(dialog).toBeHidden();
    await expect(leaveButton).toBeEnabled();
    await expect(closeButton).toBeEnabled();
  });

  await test.step("Bert leaves and no longer sees the group", async () => {
    await leaveButton.click();
    const dialog = bert.getByRole("alertdialog", { name: "Vols sortir del grup?" });
    await dialog.getByRole("button", { name: "Sortir", exact: true }).click();

    await expect(bert).toHaveURL(/\/groups$/);
    await expect(bert.getByText("Encara no tens grups.")).toBeVisible();
    await expect(section(page, "Membres").getByText(bertUser.name)).toHaveCount(0);
  });

  await test.step("Ana closes the group: the history stays, but nothing can be added", async () => {
    await closeButton.click();
    const dialog = page.getByRole("alertdialog", { name: "Vols tancar el grup?" });
    await dialog.getByRole("button", { name: "Tancar", exact: true }).click();

    await expect(page.getByText(/^Grup tancat el /)).toBeVisible();
    await expect(page.getByText("Compra del pis")).toBeVisible();
    await expect(page.getByRole("link", { name: "Afegir despesa" })).toHaveCount(0);
    await expect(page.getByText("Codi del grup")).toHaveCount(0);
    await expect(closeButton).toHaveCount(0);
  });

  await test.step("it moves to «Grups tancats» and its code stops working", async () => {
    await page.goto("/groups");
    await expect(section(page, "Grups tancats").getByRole("link")).toContainText(groupName);

    await bert.goto("/groups/join");
    await bert.getByLabel("Codi del grup").fill(code);
    await bert.getByRole("button", { name: "Unir-me" }).click();
    await expect(bert.getByText("Aquest grup està tancat.")).toBeVisible();
  });

  await bert.context().close();
});
