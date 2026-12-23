import { expect, test } from '../fixtures';
import { WorkPage } from '../page-objects/work.page';
import { WorkItemCompleteDialogPage } from '../page-objects/work-item-complete-dialog.page';
import { ConfirmDialogPage } from '../page-objects/confirm-dialog.page';
import { HistoryDialogPage } from '../page-objects/history-dialog.page';
import { stubWindowOpen, getOpenedUrls } from '../utils/window-open-stub.util';
import { legacyNotebookKeys, storedNotes } from '../utils/territory-notes.util';
import { ProfileNotesPage } from '../page-objects/profile-notes.page';
import { DesignationStatusEnum } from '../../src/models/enums/designation-status';
import { VisitOutcomeEnum } from '../../src/models/enums/visit-outcome';
import { SeedApi } from '../fixtures/database.fixture';
import { DesignationsHeaderStatusEnum } from '../../src/models/enums/designations-header-status';

/**
 * Helper: seeds one territory + one designation embedding that territory
 * with `history: []` and a future expiry. Returns all ids and seed objects.
 */
function seedActiveDesignation(
  seed: SeedApi,
  overrides?: {
    territory?: Record<string, unknown>;
    designation?: Record<string, unknown>;
    designationTerritory?: Record<string, unknown>;
  },
) {
  const territoryId = (overrides?.territory?.['id'] as string) ?? `t-${Math.random().toString(36).slice(2, 10)}`;
  const designationId = (overrides?.designation?.['id'] as string) ?? `d-${Math.random().toString(36).slice(2, 10)}`;

  const territory = seed.factories.buildTerritory({
    id: territoryId,
    congregationId: seed.ids.congregation,
    address: 'Rua das Flores, 123',
    city: 'São Paulo',
    history: [],
    ...overrides?.territory,
  });

  const designationTerritory = seed.factories.buildDesignationTerritory({
    id: territoryId,
    congregationId: seed.ids.congregation,
    address: territory.address,
    city: territory.city,
    icon: territory.icon,
    history: [],
    ...overrides?.designationTerritory,
  });

  const designation = seed.factories.buildDesignation({
    id: designationId,
    congregationId: seed.ids.congregation,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    territories: [designationTerritory],
    ...overrides?.designation,
  });

  return { territory, designation, designationTerritory, territoryId, designationId };
}

// ─── WP-10: Opening & Completing ─────────────────────────────────────────────

test.describe('Work designation — opening', () => {
  test('UC-WORK-01 — Anonymous open of active designation renders territories', async ({ page, seed, db }) => {
    const { territory, designation, designationId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    await workPage.goto(designationId);

    await expect(workPage.loading).toBeHidden();
    await expect(workPage.territoriesHeading).toBeVisible();
    const row = workPage.itemByAddress('Rua das Flores, 123');
    await expect(row).toBeVisible();
    await expect(row.locator('.work-item__title')).toHaveText('Rua das Flores, 123');
    await expect(row.locator('.work-item__footer .work-item__city')).toHaveText('São Paulo');
    await expect(row.locator('.work-item__buttons-container')).toHaveCSS('flex-direction', 'row');
    expect(page.url()).toContain(`/work/${designationId}`);

    const doc = await db.getDoc(db.collections.designations, designationId);
    expect(doc?.['territories'][0].status).toBe(DesignationStatusEnum.PENDING);
  });

  test('UC-WORK-02 — Non-existent id → blank page', async ({ page, db }) => {
    const workPage = new WorkPage(page);
    await workPage.goto('does-not-exist');

    await expect(workPage.territoriesHeading).toBeHidden();

    const doc = await db.getDoc(db.collections.designations, 'does-not-exist');
    expect(doc).toBeUndefined();
  });

  test('UC-WORK-05 — Frozen snapshot vs live territory', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    // Mutate the live territory AFTER seeding
    await db.firestore.collection(db.collections.territories).doc(territoryId).update({ address: 'Rua Editada, 2' });

    const workPage = new WorkPage(page);
    await workPage.goto(designationId);

    // Page shows the designation snapshot, not the live territory
    await expect(workPage.itemByAddress('Rua das Flores, 123')).toBeVisible();
    await expect(workPage.itemByAddress('Rua Editada, 2')).toBeHidden();

    // Persistence: live territory has the edited address, designation still has the original
    const storedTerritory = await db.getDoc(db.collections.territories, territoryId);
    expect(storedTerritory?.['address']).toBe('Rua Editada, 2');

    const storedDesignation = await db.getDoc(db.collections.designations, designationId);
    expect(storedDesignation?.['territories'][0].address).toBe('Rua das Flores, 123');
  });

  test('UC-WORK-06 — Signed-in admin sees identical page', async ({ page, seed, signInAs, db }) => {
    const { territory, designation, designationId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    await signInAs('admin');
    const workPage = new WorkPage(page);
    await workPage.goto(designationId);

    await expect(workPage.loading).toBeHidden();
    await expect(workPage.territoriesHeading).toBeVisible();
    await expect(workPage.itemByAddress('Rua das Flores, 123')).toBeVisible();
    expect((await db.getDoc(db.collections.users, seed.ids.adminUser))?.['role']).toBe('ADMIN');
  });
});

test.describe('Work designation — completing visits', () => {
  test('UC-WORK-07 — Complete visit SPOKE (visitOutcome: 0)', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    // Click checkbox to open dialog
    const row = workPage.itemByAddress('Rua das Flores, 123');
    await row.getByTestId('work-item-checkbox').click();

    // Dialog opens, 'Morador contatado' is pre-selected (SPOKE is default)
    await expect(dialog.dialog).toBeVisible();
    await expect(dialog.dialog.getByText('Concluir Visita')).toBeVisible();

    // Submit with default SPOKE
    await dialog.submit();

    // Row moves to Concluídos section
    await expect(workPage.completedHeading).toBeVisible();
    await expect(workPage.completedList.filter({ hasText: 'Rua das Flores, 123' })).toBeVisible();
    // Eraser (undo) button appears on done rows
    await expect(workPage.completedList.getByTestId('work-item-undo')).toBeVisible();

    // Persistence: subcollection gains 1 doc
    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      expect(historyDocs.length).toBe(1);
      expect(historyDocs[0]['visitOutcome']).toBe(VisitOutcomeEnum.SPOKE);
      expect(historyDocs[0]['isRevisit']).toBe(false);
      expect((await db.getDoc(db.collections.territories, territoryId))?.['lastVisit']).toBeTruthy();
    }).toPass();

    // Designation territory status: DONE
    await expect(async () => {
      const des = await db.getDoc(db.collections.designations, designationId);
      expect(des?.['territories'][0].status).toBe(DesignationStatusEnum.DONE);
    }).toPass();
  });

  test('UC-WORK-08 — Complete NOT_ANSWERED (visitOutcome: 1)', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    await workPage.itemByAddress('Rua das Flores, 123').getByTestId('work-item-checkbox').click();
    await dialog.selectOutcome('Ninguém atendeu');
    await dialog.submit();

    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      expect(historyDocs.length).toBe(1);
      expect(historyDocs[0]['visitOutcome']).toBe(VisitOutcomeEnum.NOT_ANSWERED);
      const designationDoc = await db.getDoc(db.collections.designations, designationId);
      expect(designationDoc?.['territories'][0].status).toBe(DesignationStatusEnum.DONE);
    }).toPass();
  });

  test('UC-WORK-09 — Complete MOVED (visitOutcome: 2)', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    await workPage.itemByAddress('Rua das Flores, 123').getByTestId('work-item-checkbox').click();
    await dialog.selectOutcome('Morador mudou de endereço');
    await dialog.submit();

    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      expect(historyDocs.length).toBe(1);
      expect(historyDocs[0]['visitOutcome']).toBe(VisitOutcomeEnum.MOVED);
      const designationDoc = await db.getDoc(db.collections.designations, designationId);
      expect(designationDoc?.['territories'][0].status).toBe(DesignationStatusEnum.DONE);
    }).toPass();
  });

  test('UC-WORK-10 — Complete ASKED_TO_NOT_VISIT_AGAIN (visitOutcome: 3)', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    await workPage.itemByAddress('Rua das Flores, 123').getByTestId('work-item-checkbox').click();
    await dialog.selectOutcome('Morador pediu para não ser visitado');
    await dialog.submit();

    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      expect(historyDocs.length).toBe(1);
      expect(historyDocs[0]['visitOutcome']).toBe(VisitOutcomeEnum.ASKED_TO_NOT_VISIT_AGAIN);
      const designationDoc = await db.getDoc(db.collections.designations, designationId);
      expect(designationDoc?.['territories'][0].status).toBe(DesignationStatusEnum.DONE);
    }).toPass();
  });

  test('UC-WORK-11 — Revisit makes name required', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    await workPage.itemByAddress('Rua das Flores, 123').getByTestId('work-item-checkbox').click();
    await expect(dialog.dialog).toBeVisible();

    // Tick revisit checkbox
    await dialog.revisitCheckbox.check();

    // Name empty → submit disabled, error visible
    await expect(dialog.submitButton).toBeDisabled();
    await expect(dialog.nameError).toBeVisible();
    await expect(dialog.nameError).toHaveText('Por favor, coloque o seu nome');

    // Type name → error disappears, submit enabled
    await dialog.nameInput.fill('Roberto');
    await expect(dialog.nameError).toBeHidden();
    await expect(dialog.submitButton).toBeEnabled();

    await dialog.submit();

    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      expect(historyDocs.length).toBe(1);
      expect(historyDocs[0]['isRevisit']).toBe(true);
      expect(historyDocs[0]['name']).toBe('Roberto');
    }).toPass();
  });

  test('UC-WORK-12 — Name optional without revisit', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    await workPage.itemByAddress('Rua das Flores, 123').getByTestId('work-item-checkbox').click();
    await expect(dialog.dialog).toBeVisible();

    // Revisit unticked (default), name empty
    await expect(dialog.submitButton).toBeEnabled();
    await expect(dialog.nameError).toBeHidden();

    await dialog.submit();

    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      expect(historyDocs.length).toBe(1);
      expect(historyDocs[0]['isRevisit']).toBe(false);
      expect(historyDocs[0]['name']).toBe('');
    }).toPass();
  });

  test('UC-WORK-31 — A visit is recorded without notes in history and both snapshots', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    await workPage.itemByAddress('Rua das Flores, 123').getByTestId('work-item-checkbox').click();
    await expect(dialog.dialog).toBeVisible();
    await dialog.nameInput.fill('Ana');
    await page.getByTestId('work-complete-note').fill('Conversamos sobre a Bíblia, ficou interessado.');
    await dialog.submit();

    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      const storedTerritory = await db.getDoc(db.collections.territories, territoryId);
      const storedDesignation = await db.getDoc(db.collections.designations, designationId);
      const embedded = storedDesignation?.['territories'][0];
      for (const entries of [historyDocs, storedTerritory?.['recentHistory'], embedded?.history]) {
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({
          id: historyDocs[0]['id'],
          visitOutcome: VisitOutcomeEnum.SPOKE,
          name: 'Ana',
        });
        expect(entries[0]).not.toHaveProperty('notes');
      }
    }).toPass();

    const historyDialogPage = new HistoryDialogPage(page);
    const doneRow = workPage.completedList.filter({ hasText: 'Rua das Flores, 123' });
    await doneRow.getByTestId('work-item-history').click();
    await expect(historyDialogPage.dialog).toBeVisible();
    await expect(historyDialogPage.rows).toHaveCount(1);
    await expect(historyDialogPage.rows).toContainText('Ana');
    await expect(historyDialogPage.rows).not.toContainText('Sem observações');
    await historyDialogPage.close();

    // The Personal Note is kept only on this device's notebook.
    expect((await storedNotes(page))[territoryId]?.text).toBe('Conversamos sobre a Bíblia, ficou interessado.');
    await expect(doneRow.getByTestId('work-item-note')).toContainText('Conversamos sobre a Bíblia, ficou interessado.');
  });

  test('UC-WORK-32 — Personal Note is visible and editable directly on the work item', async ({ page, seed }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    const profileNotesPage = new ProfileNotesPage(page);
    await workPage.goto(designationId);

    const row = workPage.itemByAddress('Rua das Flores, 123');
    await expect(row.getByTestId('work-item-note')).toContainText('Adicione uma nota pessoal sobre este território.');

    await row.getByTestId('work-item-note-edit').click();
    const noteInput = row.getByTestId('work-item-note-input');
    await expect(noteInput).toBeFocused();
    await noteInput.fill('Portão verde, tocar campainha');
    await row.getByTestId('work-item-note-edit').click();
    await expect(noteInput).toHaveCount(0);
    await expect(row.getByTestId('work-item-note-text')).toHaveAttribute('title', 'Portão verde, tocar campainha');
    await expect(dialog.dialog).toHaveCount(0);

    await expect.poll(async () => (await storedNotes(page))[territoryId]?.text).toBe('Portão verde, tocar campainha');

    // The same note stays visible in Concluir Visita and is not overwritten when the dialog is cancelled.
    await row.getByTestId('work-item-checkbox').click();
    await expect(dialog.dialog).toBeVisible();
    await expect(dialog.noteInput).toHaveValue('Portão verde, tocar campainha');
    await dialog.cancel();
    await expect(row.getByTestId('work-item-note')).toContainText('Portão verde, tocar campainha');

    // Anonymous visitor reads the same device notebook on /profile/notes without signing in.
    await profileNotesPage.goto();
    await expect(profileNotesPage.items).toHaveCount(1);
    await expect(
      profileNotesPage.itemByAddress('Rua das Flores, 123').getByTestId('profile-note-text'),
    ).toHaveAttribute('title', 'Portão verde, tocar campainha');
    expect(await legacyNotebookKeys(page)).toEqual([]);
  });

  test('UC-WORK-33 — Signed-in Personal Note on cold-loaded /work uses the device notebook and shows on /profile/notes', async ({
    page,
    seed,
    signInAs,
  }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const noteText = 'Nota do trabalho salva no caderno do aparelho';
    const workPage = new WorkPage(page);
    const profileNotesPage = new ProfileNotesPage(page);

    await signInAs('admin');
    await workPage.goto(designationId);

    await expect(page).toHaveURL(new RegExp(`/work/${designationId}$`));
    const row = workPage.itemByAddress('Rua das Flores, 123');
    await expect(row).toBeVisible();

    await row.getByTestId('work-item-note-edit').click();
    await row.getByTestId('work-item-note-input').fill(noteText);
    await row.getByTestId('work-item-note-edit').click();

    await expect.poll(async () => (await storedNotes(page))[territoryId]?.text).toBe(noteText);
    expect(await legacyNotebookKeys(page)).toEqual([]);

    await profileNotesPage.goto();
    await expect(profileNotesPage.items).toHaveCount(1);
    await expect(
      profileNotesPage.itemByAddress('Rua das Flores, 123').getByTestId('profile-note-text'),
    ).toHaveAttribute('title', noteText);
    expect(await legacyNotebookKeys(page)).toEqual([]);
  });
});

// ─── WP-11: Cancel, Edit, Undo ───────────────────────────────────────────────

test.describe('Work designation — cancel, edit, undo', () => {
  test('UC-WORK-15 — Cancel keeps PENDING', async ({ page, seed, db }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    const row = workPage.itemByAddress('Rua das Flores, 123');
    await row.getByTestId('work-item-checkbox').click();
    await expect(dialog.dialog).toBeVisible();

    // Make some changes in the dialog
    await dialog.selectOutcome('Ninguém atendeu');

    // Cancel
    await dialog.cancel();

    // Row stays in Territórios section, checkbox unchecked
    await expect(workPage.itemByAddress('Rua das Flores, 123')).toBeVisible();
    await expect(workPage.completedHeading).toBeHidden();

    // Persistence: subcollection empty, status PENDING
    const historyDocs = await db.getSubcollectionDocs(db.collections.territories, territoryId, db.historySubcollection);
    expect(historyDocs.length).toBe(0);

    const des = await db.getDoc(db.collections.designations, designationId);
    expect(des?.['territories'][0].status).toBe(DesignationStatusEnum.PENDING);
    expect((await db.getDoc(db.collections.territories, territoryId))?.['lastVisit']).toBeNull();
  });

  test('UC-WORK-16 — Edit preserves id/date and updates the outcome without notes', async ({ page, seed, db }) => {
    const knownHistoryId = 'history-edit-test';
    const knownDate = new Date('2024-06-15T10:00:00.000Z');

    const historyEntry = seed.factories.buildVisitHistory({
      id: knownHistoryId,
      date: knownDate,
      visitOutcome: VisitOutcomeEnum.SPOKE,
    });

    const territoryId = `t-edit-${Math.random().toString(36).slice(2, 8)}`;
    const designationId = `d-edit-${Math.random().toString(36).slice(2, 8)}`;

    const territory = seed.factories.buildTerritory({
      id: territoryId,
      congregationId: seed.ids.congregation,
      address: 'Rua Editável, 42',
      history: [historyEntry],
    });

    const designation = seed.factories.buildDesignation({
      id: designationId,
      congregationId: seed.ids.congregation,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      territories: [
        seed.factories.buildDesignationTerritory({
          id: territoryId,
          congregationId: seed.ids.congregation,
          address: 'Rua Editável, 42',
          icon: territory.icon,
          status: DesignationStatusEnum.DONE,
          history: [historyEntry],
          lastVisit: knownDate,
        }),
      ],
    });

    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    // Click edit (pencil) on the done row
    const doneRow = workPage.completedList.filter({ hasText: 'Rua Editável, 42' });
    await doneRow.getByTestId('work-item-edit').click();

    // Dialog title should be 'Editar Visita', submit label 'Atualizar'
    await expect(dialog.dialog.getByText('Editar Visita')).toBeVisible();
    await expect(dialog.submitButton).toHaveText('Atualizar');

    // The only textarea is the Personal Note, which never reaches Firestore.
    await expect(dialog.dialog.locator('textarea')).toHaveCount(1);
    await dialog.selectOutcome('Ninguém atendeu');
    await dialog.submit();

    // Persistence: the same visit is updated in all three representations.
    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      const storedTerritory = await db.getDoc(db.collections.territories, territoryId);
      const storedDesignation = await db.getDoc(db.collections.designations, designationId);
      const embedded = storedDesignation?.['territories'][0];
      for (const entries of [historyDocs, storedTerritory?.['recentHistory'], embedded?.history]) {
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ id: knownHistoryId, visitOutcome: VisitOutcomeEnum.NOT_ANSWERED });
        expect(entries[0]['date'].toDate()).toEqual(knownDate);
        expect(entries[0]).not.toHaveProperty('notes');
      }
    }).toPass();
  });

  test('UC-WORK-17 — Undo via Apagar Visita', async ({ page, seed, db }) => {
    const historyEntry = seed.factories.buildVisitHistory({
      visitOutcome: VisitOutcomeEnum.SPOKE,
    });

    const territoryId = `t-undo-${Math.random().toString(36).slice(2, 8)}`;
    const designationId = `d-undo-${Math.random().toString(36).slice(2, 8)}`;

    const territory = seed.factories.buildTerritory({
      id: territoryId,
      congregationId: seed.ids.congregation,
      address: 'Rua Reversível, 99',
      history: [historyEntry],
    });

    const designation = seed.factories.buildDesignation({
      id: designationId,
      congregationId: seed.ids.congregation,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      territories: [
        seed.factories.buildDesignationTerritory({
          id: territoryId,
          congregationId: seed.ids.congregation,
          address: 'Rua Reversível, 99',
          icon: territory.icon,
          status: DesignationStatusEnum.DONE,
          history: [historyEntry],
          lastVisit: historyEntry.date,
        }),
      ],
    });

    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const confirmDialog = new ConfirmDialogPage(page);
    await workPage.goto(designationId);

    // Click eraser (undo) on the done row
    const doneRow = workPage.completedList.filter({ hasText: 'Rua Reversível, 99' });
    await doneRow.getByTestId('work-item-undo').click();

    // Confirm dialog with 'Apagar Visita' title
    await expect(confirmDialog.dialog).toBeVisible();
    await expect(confirmDialog.title).toContainText('Apagar Visita');
    await confirmDialog.confirm();

    // Row moves back to Territórios
    await expect(workPage.itemByAddress('Rua Reversível, 99').getByTestId('work-item-checkbox')).toBeVisible();

    // Persistence: subcollection empty, designation status PENDING, lastVisit null
    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      expect(historyDocs.length).toBe(0);
      expect((await db.getDoc(db.collections.territories, territoryId))?.['lastVisit']).toBeNull();
    }).toPass();

    await expect(async () => {
      const des = await db.getDoc(db.collections.designations, designationId);
      expect(des?.['territories'][0].status).toBe(DesignationStatusEnum.PENDING);
    }).toPass();
  });
});

// ─── Conditional affordances ─────────────────────────────────────────────────

test.describe('Work designation — conditional affordances', () => {
  test('UC-WORK-18 — History button present only with embedded history', async ({ page, seed, db }) => {
    const historyEntry = seed.factories.buildVisitHistory({
      visitOutcome: VisitOutcomeEnum.SPOKE,
      name: 'Roberto',
      isRevisit: true,
    });

    const t1Id = `t-nohist-${Math.random().toString(36).slice(2, 8)}`;
    const t2Id = `t-hist-${Math.random().toString(36).slice(2, 8)}`;
    const designationId = `d-hist-${Math.random().toString(36).slice(2, 8)}`;

    const t1 = seed.factories.buildTerritory({
      id: t1Id,
      congregationId: seed.ids.congregation,
      address: 'Rua Sem Histórico, 1',
      history: [],
    });
    const t2 = seed.factories.buildTerritory({
      id: t2Id,
      congregationId: seed.ids.congregation,
      address: 'Rua Com Histórico, 2',
      history: [historyEntry],
    });

    const designation = seed.factories.buildDesignation({
      id: designationId,
      congregationId: seed.ids.congregation,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      territories: [
        seed.factories.buildDesignationTerritory({
          id: t1Id,
          congregationId: seed.ids.congregation,
          address: 'Rua Sem Histórico, 1',
          history: [],
        }),
        seed.factories.buildDesignationTerritory({
          id: t2Id,
          congregationId: seed.ids.congregation,
          address: 'Rua Com Histórico, 2',
          history: [historyEntry],
        }),
      ],
    });

    await seed.write({ territories: [t1, t2], designations: [designation] });

    const workPage = new WorkPage(page);
    const historyDialog = new HistoryDialogPage(page);
    await workPage.goto(designationId);

    // Row without history has NO history button
    const row1 = workPage.itemByAddress('Rua Sem Histórico, 1');
    await expect(row1.getByTestId('work-item-history')).toHaveCount(0);

    // Row with history HAS the icon-only history button in the horizontal footer buttons
    const row2 = workPage.itemByAddress('Rua Com Histórico, 2');
    await expect(row2.getByTestId('work-item-history')).toBeVisible();
    await expect(
      row2.locator('.work-item__footer .work-item__buttons-container').getByTestId('work-item-history'),
    ).toBeVisible();
    await expect(row2.locator('.work-item__buttons-container')).toHaveCSS('flex-direction', 'row');

    // Click history, dialog opens
    await row2.getByTestId('work-item-history').click();
    await expect(historyDialog.dialog).toBeVisible();
    await expect(historyDialog.rows).toHaveCount(1);
    await expect(historyDialog.rows).toContainText('Roberto');
    await expect(historyDialog.rows).toContainText('Revisita');
    await historyDialog.close();

    const storedDesignation = await db.getDoc(db.collections.designations, designationId);
    expect(storedDesignation).toBeDefined();
    const storedTerritories = (storedDesignation as Record<string, unknown>)['territories'] as Array<
      Record<string, unknown>
    >;
    expect(storedTerritories.find((territory) => territory['id'] === t1Id)?.['history']).toEqual([]);
    expect((storedTerritories.find((territory) => territory['id'] === t2Id)?.['history'] as unknown[]).length).toBe(1);
  });

  test('UC-WORK-19 — Maps button gated by mapsLink (Chromium _self)', async ({ page, seed, db }) => {
    const t1Id = `t-nomaps-${Math.random().toString(36).slice(2, 8)}`;
    const t2Id = `t-maps-${Math.random().toString(36).slice(2, 8)}`;
    const designationId = `d-maps-${Math.random().toString(36).slice(2, 8)}`;
    const mapsUrl = 'https://maps.google.com/?q=-23.5,-46.6';

    const t1 = seed.factories.buildTerritory({
      id: t1Id,
      congregationId: seed.ids.congregation,
      address: 'Rua Sem Mapa, 10',
      mapsLink: '',
      history: [],
    });
    const t2 = seed.factories.buildTerritory({
      id: t2Id,
      congregationId: seed.ids.congregation,
      address: 'Rua Com Mapa, 20',
      mapsLink: mapsUrl,
      history: [],
    });

    const designation = seed.factories.buildDesignation({
      id: designationId,
      congregationId: seed.ids.congregation,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      territories: [
        seed.factories.buildDesignationTerritory({
          id: t1Id,
          congregationId: seed.ids.congregation,
          address: 'Rua Sem Mapa, 10',
          history: [],
        }),
        seed.factories.buildDesignationTerritory({
          id: t2Id,
          congregationId: seed.ids.congregation,
          address: 'Rua Com Mapa, 20',
          mapsLink: mapsUrl,
          history: [],
        }),
      ],
    });

    await seed.write({ territories: [t1, t2], designations: [designation] });

    // Stub window.open BEFORE navigating
    await stubWindowOpen(page);

    const workPage = new WorkPage(page);
    await workPage.goto(designationId);

    // Row without mapsLink has NO maps button
    const row1 = workPage.itemByAddress('Rua Sem Mapa, 10');
    await expect(row1.getByTestId('work-item-maps')).toHaveCount(0);

    // Row with mapsLink HAS maps button
    const row2 = workPage.itemByAddress('Rua Com Mapa, 20');
    await expect(row2.getByTestId('work-item-maps')).toBeVisible();

    // Click maps button, assert recorded URL
    await row2.getByTestId('work-item-maps').click();
    const openedUrls = await getOpenedUrls(page);
    expect(openedUrls.length).toBeGreaterThanOrEqual(1);
    expect(openedUrls.some((url) => url.includes('maps.google.com'))).toBe(true);

    const storedDesignation = await db.getDoc(db.collections.designations, designationId);
    expect(storedDesignation).toBeDefined();
    const storedTerritories = (storedDesignation as Record<string, unknown>)['territories'] as Array<
      Record<string, unknown>
    >;
    expect(storedTerritories.find((territory) => territory['id'] === t1Id)?.['mapsLink']).toBeUndefined();
    expect(storedTerritories.find((territory) => territory['id'] === t2Id)?.['mapsLink']).toBe(mapsUrl);
  });
});

test.describe('Work designation progress tracking', () => {
  test('UC-WORK-25 — Completing a visit writes its outcome to header progress', async ({ page, seed, db }) => {
    const header = seed.factories.buildDesignationsHeader({
      id: 'work-progress-complete',
      congregationId: seed.ids.congregation,
      createdBy: seed.ids.adminUser,
      status: DesignationsHeaderStatusEnum.IN_PROGRESS,
    });
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed, {
      designation: { designationHeaderId: header.id },
    });
    await seed.write({
      territories: [territory],
      designations: [designation],
      designationsHeaders: [header],
      designationsProgress: [
        seed.factories.buildDesignationsProgress({
          headerId: header.id,
          congregationId: seed.ids.congregation,
          designations: {
            [designationId]: {
              territoriesTotal: 1,
              createdAt: designation.createdAt,
              expiresAt: designation.expiresAt,
            },
          },
        }),
      ],
    });
    const work = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await work.goto(designationId);
    await work.itemByAddress(territory.address).getByTestId('work-item-checkbox').click();
    await dialog.submit();
    await expect
      .poll(async () => {
        const snapshot = await db.firestore
          .collection(db.collections.designations_header)
          .doc(header.id)
          .collection('progress')
          .doc('summary')
          .get();
        return snapshot.data()?.['territories']?.[`${designationId}_${territoryId}`]?.['outcome'];
      })
      .toBe(VisitOutcomeEnum.SPOKE);
  });

  test('UC-WORK-26 — Editing a visit overwrites its progress outcome', async ({ page, seed, db }) => {
    const header = seed.factories.buildDesignationsHeader({
      id: 'work-progress-edit',
      congregationId: seed.ids.congregation,
      createdBy: seed.ids.adminUser,
    });
    const { territory, designationId, territoryId } = seedActiveDesignation(seed);
    const history = seed.factories.buildVisitHistory({ visitOutcome: VisitOutcomeEnum.SPOKE });
    const doneTerritory = seed.factories.buildDesignationTerritory({
      ...territory,
      status: DesignationStatusEnum.DONE,
      history: [history],
    });
    const designation = seed.factories.buildDesignation({
      id: designationId,
      congregationId: seed.ids.congregation,
      designationHeaderId: header.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      territories: [doneTerritory],
    });
    await seed.write({
      territories: [{ ...territory, history: [history] }],
      designations: [designation],
      designationsHeaders: [header],
      designationsProgress: [
        seed.factories.buildDesignationsProgress({
          headerId: header.id,
          congregationId: seed.ids.congregation,
          designations: {
            [designationId]: {
              territoriesTotal: 1,
              createdAt: designation.createdAt,
              expiresAt: designation.expiresAt,
            },
          },
          territories: {
            [`${designationId}_${territoryId}`]: {
              designationId,
              territoryId,
              outcome: VisitOutcomeEnum.SPOKE,
              completedAt: history.date,
            },
          },
        }),
      ],
    });
    const work = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await work.goto(designationId);
    await work.completedList.getByTestId('work-item-edit').click();
    await dialog.selectOutcome('Ninguém atendeu');
    await dialog.submit();
    await expect
      .poll(async () => {
        const snapshot = await db.firestore
          .collection(db.collections.designations_header)
          .doc(header.id)
          .collection('progress')
          .doc('summary')
          .get();
        return snapshot.data()?.['territories']?.[`${designationId}_${territoryId}`]?.['outcome'];
      })
      .toBe(VisitOutcomeEnum.NOT_ANSWERED);
  });

  test('UC-WORK-27 — Undo removes the territory progress entry', async ({ page, seed, db }) => {
    const header = seed.factories.buildDesignationsHeader({
      id: 'work-progress-undo',
      congregationId: seed.ids.congregation,
      createdBy: seed.ids.adminUser,
    });
    const { territory, designationId, territoryId } = seedActiveDesignation(seed);
    const history = seed.factories.buildVisitHistory({ visitOutcome: VisitOutcomeEnum.SPOKE });
    const doneTerritory = seed.factories.buildDesignationTerritory({
      ...territory,
      status: DesignationStatusEnum.DONE,
      history: [history],
    });
    const designation = seed.factories.buildDesignation({
      id: designationId,
      congregationId: seed.ids.congregation,
      designationHeaderId: header.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      territories: [doneTerritory],
    });
    await seed.write({
      territories: [{ ...territory, history: [history] }],
      designations: [designation],
      designationsHeaders: [header],
      designationsProgress: [
        seed.factories.buildDesignationsProgress({
          headerId: header.id,
          congregationId: seed.ids.congregation,
          designations: {
            [designationId]: {
              territoriesTotal: 1,
              createdAt: designation.createdAt,
              expiresAt: designation.expiresAt,
            },
          },
          territories: {
            [`${designationId}_${territoryId}`]: {
              designationId,
              territoryId,
              outcome: VisitOutcomeEnum.SPOKE,
              completedAt: history.date,
            },
          },
        }),
      ],
    });
    const work = new WorkPage(page);
    const confirm = new ConfirmDialogPage(page);
    await work.goto(designationId);
    await work.completedList.getByTestId('work-item-undo').click();
    await confirm.confirm();
    await expect
      .poll(async () => {
        const snapshot = await db.firestore
          .collection(db.collections.designations_header)
          .doc(header.id)
          .collection('progress')
          .doc('summary')
          .get();
        return Object.hasOwn(snapshot.data()?.['territories'] ?? {}, `${designationId}_${territoryId}`);
      })
      .toBe(false);
  });

  test('UC-WORK-28 — A legacy designation without a header completes without progress writes or alert', async ({
    page,
    seed,
    db,
  }) => {
    const { territory, designation, designationId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });
    const alerts: string[] = [];
    page.on('dialog', async (dialog) => {
      alerts.push(dialog.message());
      await dialog.dismiss();
    });
    const work = new WorkPage(page);
    await work.goto(designationId);
    await work.itemByAddress(territory.address).getByTestId('work-item-checkbox').click();
    await new WorkItemCompleteDialogPage(page).submit();
    await expect(work.completedHeading).toBeVisible();
    expect(alerts).toEqual([]);
    expect(await db.firestore.collection('designations_header').listDocuments()).toHaveLength(0);
  });

  test('UC-WORK-29 — Missing legacy header progress does not alert the publisher', async ({ page, seed, db }) => {
    const header = seed.factories.buildDesignationsHeader({
      id: 'work-progress-missing',
      congregationId: seed.ids.congregation,
      createdBy: seed.ids.adminUser,
    });
    const { territory, designation: original, designationId } = seedActiveDesignation(seed);
    const designation = { ...original, designationHeaderId: header.id };
    await seed.write({ territories: [territory], designations: [designation], designationsHeaders: [header] });
    const alerts: string[] = [];
    page.on('dialog', async (dialog) => {
      alerts.push(dialog.message());
      await dialog.dismiss();
    });
    const work = new WorkPage(page);
    await work.goto(designationId);
    await work.itemByAddress(territory.address).getByTestId('work-item-checkbox').click();
    await new WorkItemCompleteDialogPage(page).submit();
    await expect(work.completedHeading).toBeVisible();
    expect(alerts).toEqual([]);
    expect(
      await db.firestore
        .collection(db.collections.designations_header)
        .doc(header.id)
        .collection('progress')
        .doc('summary')
        .get()
        .then((snapshot) => snapshot.exists),
    ).toBe(false);
  });
});

// ─── Expiry ──────────────────────────────────────────────────────────────────

test.describe('Work designation — expiry', () => {
  test('UC-WORK-20 — Expired + blocking → all disabled', async ({ page, seed, db }) => {
    const { territory, designation, designationId } = seedActiveDesignation(seed, {
      designation: {
        expiresAt: new Date('2020-01-01'),
        settings: { shouldDesignationBlockAfterExpired: true },
      },
    });
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    await workPage.goto(designationId);

    // Expired note visible
    await expect(workPage.expiredNote).toBeVisible();
    await expect(workPage.expiredNote).toContainText('Essa designação está desabilitada');

    // Checkbox disabled
    const checkbox = workPage.itemByAddress('Rua das Flores, 123').getByTestId('work-item-checkbox');
    await expect(checkbox).toBeDisabled();

    // Persistence: no writes happened — subcollection empty
    const historyDocs = await db.getSubcollectionDocs(
      db.collections.territories,
      designation.territories[0].id,
      db.historySubcollection,
    );
    expect(historyDocs.length).toBe(0);
  });

  test('UC-WORK-21 — Expired + non-blocking (⚠ defect)', async ({ page, seed, db }) => {
    const mapsUrl = 'https://maps.google.com/?q=-23.5,-46.6';

    const { territory, designation, designationId } = seedActiveDesignation(seed, {
      territory: { mapsLink: mapsUrl },
      designation: {
        expiresAt: new Date('2020-01-01'),
        settings: { shouldDesignationBlockAfterExpired: false },
      },
      designationTerritory: { mapsLink: mapsUrl },
    });
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    await workPage.goto(designationId);

    // Expired note STILL visible (isDisabled check — expiresAt < now)
    await expect(workPage.expiredNote).toBeVisible();

    // Checkbox STILL disabled (defect: isDisabled is true regardless of blocking)
    const row = workPage.itemByAddress('Rua das Flores, 123');
    const checkbox = row.getByTestId('work-item-checkbox');
    await expect(checkbox).toBeDisabled();

    // BUT maps button NOT disabled (only maps responds to shouldDesignationBlockAfterExpired)
    const mapsButton = row.getByTestId('work-item-maps');
    await expect(mapsButton).toBeVisible();
    await expect(mapsButton).toBeEnabled();

    expect(
      await db.getSubcollectionDocs(db.collections.territories, designation.territories[0].id, db.historySubcollection),
    ).toHaveLength(0);
  });
});

// ─── Completion state ────────────────────────────────────────────────────────

test.describe('Work designation — completion state', () => {
  test('UC-WORK-22 — Parabéns! all-done', async ({ page, seed, db }) => {
    const { territory, designation, designationId } = seedActiveDesignation(seed);
    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    // Complete the single territory
    await workPage.itemByAddress('Rua das Flores, 123').getByTestId('work-item-checkbox').click();
    await dialog.submit();

    // All-done message
    await expect(workPage.allDone).toBeVisible();
    await expect(workPage.allDone).toHaveText('Parabéns!');
    await expect(
      page.getByText('Todos os territórios foram concluidos, que Jeová abençoe seu trabalho!'),
    ).toBeVisible();

    // Persistence: all territories DONE
    await expect(async () => {
      const des = await db.getDoc(db.collections.designations, designationId);
      const allDone = des?.['territories'].every(
        (t: Record<string, unknown>) => t['status'] === DesignationStatusEnum.DONE,
      );
      expect(allDone).toBe(true);
    }).toPass();
  });

  test('UC-WORK-23 — recentHistory overwrite (⚠ defect)', async ({ page, seed, db }) => {
    const territoryId = `t-recent-${Math.random().toString(36).slice(2, 8)}`;
    const designationId = `d-recent-${Math.random().toString(36).slice(2, 8)}`;

    // Seed territory with 5 pre-existing visits
    const existingHistory = Array.from({ length: 5 }, (_, i) =>
      seed.factories.buildVisitHistory({
        date: new Date(Date.UTC(2024, 0, 15 - i)),
      }),
    );

    const territory = seed.factories.buildTerritory({
      id: territoryId,
      congregationId: seed.ids.congregation,
      address: 'Rua Histórica, 500',
      history: existingHistory,
    });

    // Designation embeds with history: [] (designation-level only)
    const designation = seed.factories.buildDesignation({
      id: designationId,
      congregationId: seed.ids.congregation,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      territories: [
        seed.factories.buildDesignationTerritory({
          id: territoryId,
          congregationId: seed.ids.congregation,
          address: 'Rua Histórica, 500',
          icon: territory.icon,
          history: [],
        }),
      ],
    });

    await seed.write({ territories: [territory], designations: [designation] });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    await workPage.goto(designationId);

    // Complete the visit (6th overall, 1st in designation)
    await workPage.itemByAddress('Rua Histórica, 500').getByTestId('work-item-checkbox').click();
    await dialog.submit();

    // Persistence: subcollection has 6 docs (5 pre-existing + 1 new)
    await expect(async () => {
      const historyDocs = await db.getSubcollectionDocs(
        db.collections.territories,
        territoryId,
        db.historySubcollection,
      );
      expect(historyDocs.length).toBe(6);
    }).toPass();

    // DEFECT: recentHistory is overwritten to length 1 (only the designation-level history)
    // because the app passes designation.history (which only has the 1 new entry) to territory.update,
    // which slices the last 5 from that array.
    await expect(async () => {
      const territoryDoc = await db.getDoc(db.collections.territories, territoryId);
      expect(territoryDoc?.['recentHistory']?.length).toBe(1);
    }).toPass();
  });

  test('UC-WORK-30 — Completing, editing, and undoing a visit preserves current territory city and metadata', async ({
    page,
    seed,
    db,
  }) => {
    const { territory, designation, designationId, territoryId } = seedActiveDesignation(seed, {
      territory: {
        city: 'São Paulo',
        address: 'Rua Original, 100',
        note: 'Nota Original',
        positionIndex: 1,
      },
      designationTerritory: {
        city: 'São Paulo',
        address: 'Rua Original, 100',
        note: 'Nota Original',
        positionIndex: 1,
      },
    });
    await seed.write({ territories: [territory], designations: [designation] });

    // Simulate a City rename and Territory metadata update AFTER the designation was created
    await db.firestore.collection(db.collections.territories).doc(territoryId).update({
      city: 'São Paulo Zona Sul',
      address: 'Rua Atualizada, 200',
      note: 'Nota Atualizada',
      positionIndex: 5,
    });

    const workPage = new WorkPage(page);
    const dialog = new WorkItemCompleteDialogPage(page);
    const confirmDialog = new ConfirmDialogPage(page);
    await workPage.goto(designationId);

    // 1. Complete the visit
    await workPage.itemByAddress('Rua Original, 100').getByTestId('work-item-checkbox').click();
    await dialog.nameInput.fill('Ana');
    await dialog.submit();

    await expect(workPage.completedHeading).toBeVisible();
    await expect
      .poll(async () => {
        const doc = await db.getDoc(db.collections.territories, territoryId);
        return doc?.['recentHistory']?.length;
      })
      .toBe(1);

    let liveTerritory = await db.getDoc(db.collections.territories, territoryId);
    expect(liveTerritory?.['city']).toBe('São Paulo Zona Sul');
    expect(liveTerritory?.['address']).toBe('Rua Atualizada, 200');
    expect(liveTerritory?.['note']).toBe('Nota Atualizada');
    expect(liveTerritory?.['positionIndex']).toBe(5);
    expect(liveTerritory?.['lastVisit']).toBeTruthy();

    // 2. Edit the completed visit
    const doneRow = workPage.completedList.filter({ hasText: 'Rua Original, 100' });
    await doneRow.getByTestId('work-item-edit').click();
    await expect(dialog.dialog.getByText('Editar Visita')).toBeVisible();
    await expect(dialog.nameInput).toHaveValue('Ana');
    await dialog.selectOutcome('Ninguém atendeu');
    await dialog.submit();

    await expect
      .poll(async () => {
        const doc = await db.getDoc(db.collections.territories, territoryId);
        return doc?.['recentHistory']?.[0]?.['visitOutcome'];
      })
      .toBe(VisitOutcomeEnum.NOT_ANSWERED);

    liveTerritory = await db.getDoc(db.collections.territories, territoryId);
    expect(liveTerritory?.['city']).toBe('São Paulo Zona Sul');
    expect(liveTerritory?.['address']).toBe('Rua Atualizada, 200');
    expect(liveTerritory?.['note']).toBe('Nota Atualizada');
    expect(liveTerritory?.['positionIndex']).toBe(5);

    // 3. Undo the completed visit
    await doneRow.getByTestId('work-item-undo').click();
    await expect(confirmDialog.dialog).toBeVisible();
    await confirmDialog.confirm();

    await expect(async () => {
      const doc = await db.getDoc(db.collections.territories, territoryId);
      expect(doc?.['lastVisit']).toBeNull();
      expect(doc?.['recentHistory']).toEqual([]);
      expect(doc?.['city']).toBe('São Paulo Zona Sul');
      expect(doc?.['address']).toBe('Rua Atualizada, 200');
      expect(doc?.['note']).toBe('Nota Atualizada');
      expect(doc?.['positionIndex']).toBe(5);
    }).toPass();
  });
});
