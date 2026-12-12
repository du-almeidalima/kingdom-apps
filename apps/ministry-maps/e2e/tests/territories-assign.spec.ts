import { expect, test } from '../fixtures';
import type { Locator, Page } from '@playwright/test';
import { AssignTerritoriesPage } from '../page-objects/assign-territories.page';
import { SortFilterDialogPage } from '../page-objects/sort-filter-dialog.page';
import { ConfirmDialogPage } from '../page-objects/confirm-dialog.page';
import { ToastPage } from '../page-objects/toast.page';
import { captureWhatsAppPopup, recordedOpenUrls, recordWindowOpen } from '../utils/whatsapp-link.util';
import { storedNotes, writeStoredNotes } from '../utils/territory-notes.util';
import * as firebaseAdmin from 'firebase-admin';
import { RoleEnum } from '../../src/models/enums/role';
import { VisitOutcomeEnum } from '../../src/models/enums/visit-outcome';
import { DesignationsHeaderStatusEnum } from '../../src/models/enums/designations-header-status';
import { DesignationsHeaderClosedByEnum } from '../../src/models/enums/designations-header-closed-by';
import { expectData } from '../utils/firestore-assert.util';

/** Extract the designation id from a `/work/{id}` share URL. */
function designationIdFromShareUrl(sharedUrl: string): string {
  const idx = sharedUrl.indexOf('/work/');
  return sharedUrl.slice(idx + '/work/'.length);
}

// Playwright treats plain text inside a <label> of a disabled input as disabled; send real pointer taps instead.
async function tapAtCenter(page: Page, locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Target element has no bounding box to tap.');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

// ─── WP-18: assign listing & selection ────────────────────────────────────────

test.describe('Assign territories — listing & selection (WP-18)', () => {
  test.use({ role: 'admin' });

  test('UC-ASSIGN-01 — page renders for an authorised user: per-city list, default order, disabled submit', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    await expect(assignPage.heading).toHaveText('Designar Território');
    // City pre-selected to the first city (São Paulo).
    await expect(assignPage.cityFilter).toHaveValue('São Paulo');

    // Two São Paulo territories ordered by positionIndex (0 before 2).
    await expect(assignPage.checkboxes).toHaveCount(2);
    await expect(assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros')).toBeVisible();
    await expect(assignPage.checkboxByAddress('Rua Harmonia, 300 - Vila Madalena')).toBeVisible();
    // The two checkbox rows render in positionIndex order.
    await expect(assignPage.checkboxes.nth(0)).toContainText('Rua das Acácias, 45 - Pinheiros');

    // FAB renders disabled (no selection).
    await expect(assignPage.fab).toBeDisabled();

    expect((await db.getDoc(db.collections.territories, 'seed-territory-1'))?.['positionIndex']).toBe(0);
    expect((await db.getDoc(db.collections.territories, 'seed-territory-3'))?.['positionIndex']).toBe(2);
    // No designation created.
    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(1);
  });

  test('UC-ASSIGN-02 — city select mirrors congregation.cities; "Todas" is last and alphabetical', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    await expect(assignPage.cityFilter).toBeVisible();
    const options = await assignPage.cityFilter.locator('option').allTextContents();
    expect(options).toEqual(['São Paulo', 'Osasco', 'Todas']);
    await expect(assignPage.checkboxes).toHaveCount(2);

    // Selecting Osasco shows only its single territory.
    await assignPage.selectCity('Osasco');
    await expect(assignPage.checkboxes).toHaveCount(1);
    await expect(assignPage.checkboxByAddress('Av. dos Autonomistas, 1200 - Centro')).toBeVisible();

    // "Todas" sorts alphabetically by city → Osasco's territory first.
    await assignPage.showAllCities();
    await expect(assignPage.checkboxes).toHaveCount(3);
    await expect(assignPage.checkboxes.nth(0)).toContainText('Av. dos Autonomistas, 1200 - Centro');

    expect((await db.getDoc(db.collections.congregations, 'seed-congregation'))?.['cities']).toEqual([
      'São Paulo',
      'Osasco',
    ]);
  });

  test('UC-ASSIGN-02b — pre-selects detected city from sessionStorage cache instead of first city', async ({
    authenticatedPage,
  }) => {
    await authenticatedPage.evaluate(() => sessionStorage.setItem('ministry-maps:detected-city', 'osasco'));

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    await expect(assignPage.cityFilter).toHaveValue('Osasco');
    await expect(assignPage.checkboxes).toHaveCount(1);
    await expect(assignPage.checkboxByAddress('Av. dos Autonomistas, 1200 - Centro')).toBeVisible();
  });

  test('UC-ASSIGN-03 — zero-territory congregation: renders, cannot submit', async ({
    seed,
    signInAsUser,
    db,
    page,
  }) => {
    const congregation = seed.factories.buildCongregation({ cities: ['São Paulo'] });
    const admin = seed.factories.buildUser({
      role: RoleEnum.ADMIN,
      congregationId: congregation.id,
    });
    await seed.write({ congregations: [congregation], users: [admin] });

    await signInAsUser(admin.id);
    const assignPage = new AssignTerritoriesPage(page);
    await assignPage.goto();

    // Page renders without crashing; zero rows; FAB permanently disabled.
    await expect(assignPage.heading).toBeVisible();
    await expect(assignPage.checkboxes).toHaveCount(0);
    await expect(assignPage.fab).toBeDisabled();

    // Persistence: new congregation has no territories and no new designation.
    expect(await db.queryWhere(db.collections.territories, 'congregationId', '==', congregation.id)).toHaveLength(0);
    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(1);
  });

  test('UC-ASSIGN-04 — empty `cities` falls back to "Todas"', async ({ seed, signInAsUser, db, page }) => {
    const congregation = seed.factories.buildCongregation({ cities: [] });
    const admin = seed.factories.buildUser({
      role: RoleEnum.ADMIN,
      congregationId: congregation.id,
    });
    await seed.write({ congregations: [congregation], users: [admin] });

    await signInAsUser(admin.id);
    const assignPage = new AssignTerritoriesPage(page);
    await assignPage.goto();

    // CityLocatorService falls back to ALL_OPTION ('ALL'), so the page renders gracefully.
    await expect(assignPage.heading).toBeVisible();
    await expect(assignPage.cityFilter).toBeVisible();
    const options = await assignPage.cityFilter.locator('option').allTextContents();
    expect(options).toEqual(['Todas']);
    await expect(assignPage.cityFilter).toHaveValue('ALL');
    await expect(assignPage.list).toBeVisible();
    await expect(assignPage.checkboxes).toHaveCount(0);
    await expect(assignPage.fab).toBeDisabled();

    expect((await db.getDoc(db.collections.congregations, congregation.id))?.['cities']).toEqual([]);
    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(1);
  });

  test('UC-ASSIGN-05 — search narrows the checkbox list', async ({ authenticatedPage, db }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    await assignPage.search('acácias');
    await expect(assignPage.checkboxes).toHaveCount(1);
    await expect(assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros')).toBeVisible();

    // Clearing restores both São Paulo territories.
    await assignPage.search('');
    await expect(assignPage.checkboxes).toHaveCount(2);

    expect((await db.getDoc(db.collections.territories, 'seed-territory-1'))?.['address']).toBe(
      'Rua das Acácias, 45 - Pinheiros',
    );
  });

  test('UC-ASSIGN-06 — "Estudantes da Bíblia" toggle gates bible-student territories from selection', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Both São Paulo territories listed by default.
    await expect(assignPage.checkboxes).toHaveCount(2);

    const sortFilter = new SortFilterDialogPage(authenticatedPage);
    await sortFilter.open();
    await sortFilter.toggleByTitle('Estudantes da Bíblia');
    await sortFilter.apply();

    // Bible-student territory disappears entirely (cannot be selected).
    await expect(assignPage.checkboxByAddress('Rua Harmonia, 300 - Vila Madalena')).toHaveCount(0);
    await expect(assignPage.checkboxes).toHaveCount(1);

    expect((await db.getDoc(db.collections.territories, 'seed-territory-3'))?.['isBibleStudent']).toBe(true);
  });

  test('UC-ASSIGN-07 — moved territory → "Se Mudou" confirm', async ({ authenticatedPage, seed, db }) => {
    const moved = seed.factories.buildTerritory({
      congregationId: seed.ids.congregation,
      city: 'São Paulo',
      address: 'Rua do Mudado, 50',
      note: 'Se mudou.',
      history: [
        seed.factories.buildVisitHistory({
          visitOutcome: VisitOutcomeEnum.MOVED,
          isResolved: false,
          date: new Date(),
        }),
      ],
    });
    await seed.write({ territories: [moved] });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Reveal the moved territory via the toggle.
    const sortFilter = new SortFilterDialogPage(authenticatedPage);
    await sortFilter.open();
    await sortFilter.toggleByTitle('Territórios que Mudaram');
    await sortFilter.apply();

    await assignPage.check('Rua do Mudado, 50');

    // ConfirmDialog titled "Se Mudou".
    const confirm = new ConfirmDialogPage(authenticatedPage);
    await expect(confirm.dialog).toBeVisible();
    await expect(confirm.title).toHaveText('Se Mudou');
    await expect(
      authenticatedPage.getByText('Um publicador recentemente relatou que esse morador se mudou.'),
    ).toBeVisible();
    await expect(authenticatedPage.getByText('Você deseja designar esse território mesmo assim?')).toBeVisible();
    await confirm.confirm();

    // Confirming keeps the checkbox ticked.
    await expect(assignPage.fab).toBeEnabled();

    const stored = await db.getDoc(db.collections.territories, moved.id);
    const rh = stored?.['recentHistory'] as Array<Record<string, unknown>>;
    expect(rh.some((h) => h['visitOutcome'] === VisitOutcomeEnum.MOVED && h['isResolved'] === false)).toBe(true);
  });

  test('UC-ASSIGN-08 — no-visit territory → "Não visitar" confirm', async ({ authenticatedPage, seed, db }) => {
    const tenMonthsAgo = new Date();
    tenMonthsAgo.setMonth(tenMonthsAgo.getMonth() - 10);
    const stopVisit = seed.factories.buildTerritory({
      congregationId: seed.ids.congregation,
      city: 'São Paulo',
      address: 'Rua do Recusa, 11',
      note: 'Recusa.',
      history: [
        seed.factories.buildVisitHistory({
          visitOutcome: VisitOutcomeEnum.ASKED_TO_NOT_VISIT_AGAIN,
          isResolved: false,
          date: tenMonthsAgo,
        }),
      ],
    });
    await seed.write({ territories: [stopVisit] });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await assignPage.check('Rua do Recusa, 11');

    const confirm = new ConfirmDialogPage(authenticatedPage);
    await expect(confirm.dialog).toBeVisible();
    await expect(confirm.title).toHaveText('Não visitar');
    await expect(
      authenticatedPage.getByText('Esse morador pediu para não ser visitado por uma Testemunha de Jeová.'),
    ).toBeVisible();
    await expect(authenticatedPage.getByText('Você deseja designar esse território mesmo assim?')).toBeVisible();

    const stored = await db.getDoc(db.collections.territories, stopVisit.id);
    const rh = stored?.['recentHistory'] as Array<Record<string, unknown>>;
    expect(
      rh.some((h) => h['visitOutcome'] === VisitOutcomeEnum.ASKED_TO_NOT_VISIT_AGAIN && h['isResolved'] === false),
    ).toBe(true);
  });

  test('UC-ASSIGN-09 — ticking/unticking toggles the submit disabled state', async ({ authenticatedPage, db }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    await expect(assignPage.fab).toBeDisabled();
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await expect(assignPage.fab).toBeEnabled();
    // Untick → disabled again.
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await expect(assignPage.fab).toBeDisabled();

    // Pure client state — no designation written.
    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(1);
  });

  test('UC-ASSIGN-10 — declining the moved confirmation reverts the checkbox to unchecked', async ({
    authenticatedPage,
    seed,
    db,
  }) => {
    const moved = seed.factories.buildTerritory({
      congregationId: seed.ids.congregation,
      city: 'São Paulo',
      address: 'Rua do Mudado, 50',
      note: 'Se mudou.',
      history: [
        seed.factories.buildVisitHistory({
          visitOutcome: VisitOutcomeEnum.MOVED,
          isResolved: false,
          date: new Date(),
        }),
      ],
    });
    await seed.write({ territories: [moved] });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    const sortFilter = new SortFilterDialogPage(authenticatedPage);
    await sortFilter.open();
    await sortFilter.toggleByTitle('Territórios que Mudaram');
    await sortFilter.apply();

    await assignPage.check('Rua do Mudado, 50');
    const confirm = new ConfirmDialogPage(authenticatedPage);
    await expect(confirm.dialog).toBeVisible();
    // Cancel → checkbox reverts to unchecked.
    await confirm.cancel();
    await expect.poll(() => assignPage.isChecked('Rua do Mudado, 50')).toBe(false);
    // FAB disabled (selection reverted).
    await expect(assignPage.fab).toBeDisabled();

    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(1);
  });

  test('UC-ASSIGN-11 — selections persist across city switches (invisibly)', async ({ authenticatedPage }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Tick a São Paulo territory.
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await expect(assignPage.fab).toBeEnabled();

    // Switch to Osasco and tick its territory; FAB stays enabled throughout.
    await assignPage.selectCity('Osasco');
    await assignPage.check('Av. dos Autonomistas, 1200 - Centro');
    await expect(assignPage.fab).toBeEnabled();

    // Switch back to São Paulo — the original selection is still ticked.
    await assignPage.selectCity('São Paulo');
    await expect.poll(() => assignPage.isChecked('Rua das Acácias, 45 - Pinheiros')).toBe(true);
  });
});

// ─── WP-19: assign creation & share ───────────────────────────────────────────

test.describe('Assign territories — creation & share (WP-19)', () => {
  test.use({ role: 'admin' });

  // UC-ASSIGN-12 previously locked the absence of a selected-count UI; the FAB
  // badge (fab-badge testid) now provides it.
  test('UC-ASSIGN-12 — Dock counter counts the selected territories across city switches', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Dock badge starts at 0 while nothing is selected.
    await expect(assignPage.selectedCount).toHaveText('0');

    // Tick 2 territories across 2 different cities (UC-ASSIGN-11's cross-city accumulation).
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await expect(assignPage.selectedCount).toHaveText('1');
    await assignPage.selectCity('Osasco');
    await assignPage.check('Av. dos Autonomistas, 1200 - Centro');
    await expect(assignPage.selectedCount).toHaveText('2');

    // Submitting resets the count (badge resets to 0, submit button disabled again).
    const { sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    expect(sharedUrl).toContain('/work/');
    await expect(assignPage.selectedCount).toHaveText('0');
    await expect(assignPage.fab).toBeDisabled();

    // One new designation holding both territories.
    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(2);
  });

  test('UC-ASSIGN-13 — `expiresAt` is createdAt plus 7 days, in raw milliseconds', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');

    const beforeMs = Date.now();
    const { sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const designationId = designationIdFromShareUrl(sharedUrl);

    // expiresAt ≈ createdAt + 7 days (raw ms, no day-boundary truncation).
    await expect(async () => {
      const snap = await db.getDocSnapshot(db.collections.designations, designationId);
      const data = expectData(snap.data());
      const createdAt = data['createdAt'].toMillis();
      const expiresAt = data['expiresAt'].toMillis();
      expect(expiresAt - createdAt).toBeGreaterThanOrEqual(7 * 86_400_000 - 5_000);
      expect(expiresAt - createdAt).toBeLessThanOrEqual(7 * 86_400_000 + 5_000);
      // Sanity: createdAt ≈ submit time.
      expect(createdAt).toBeGreaterThanOrEqual(beforeMs);
    }).toPass();
  });

  test('UC-ASSIGN-14 — missing congregation settings fall back to the env default (45 days)', async ({
    seed,
    signInAsUser,
    db,
    page,
  }) => {
    const congregation = seed.factories.buildCongregation({ cities: ['São Paulo'] });
    const admin = seed.factories.buildUser({ role: RoleEnum.ADMIN, congregationId: congregation.id });
    const territory = seed.factories.buildTerritory({
      congregationId: congregation.id,
      city: 'São Paulo',
      address: 'Rua Sem Settings, 1',
      history: [],
    });
    await seed.write({ congregations: [congregation], users: [admin], territories: [territory] });
    // Remove designationAccessExpiryDays so the BO falls back to the env default (45).
    await db.firestore
      .collection(db.collections.congregations)
      .doc(congregation.id)
      .update({ 'settings.designationAccessExpiryDays': firebaseAdmin.firestore.FieldValue.delete() });

    await signInAsUser(admin.id);
    const assignPage = new AssignTerritoriesPage(page);
    await assignPage.goto();
    await assignPage.check('Rua Sem Settings, 1');

    const { sharedUrl } = await captureWhatsAppPopup(page, () => assignPage.fab.click());
    const designationId = designationIdFromShareUrl(sharedUrl);

    await expect(async () => {
      const snap = await db.getDocSnapshot(db.collections.designations, designationId);
      const data = expectData(snap.data());
      const diff = data['expiresAt'].toMillis() - data['createdAt'].toMillis();
      // 45-day env default, not the 7-day baseline.
      expect(diff).toBeGreaterThanOrEqual(45 * 86_400_000 - 5_000);
      expect(diff).toBeLessThanOrEqual(45 * 86_400_000 + 5_000);
    }).toPass();
  });

  test('UC-ASSIGN-15 — submitting creates one designations doc with the expected top-level fields', async ({
    authenticatedPage,
    seed,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await assignPage.check('Rua Harmonia, 300 - Vila Madalena');

    const { sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const designationId = designationIdFromShareUrl(sharedUrl);

    await expect(async () => {
      const snap = await db.getDocSnapshot(db.collections.designations, designationId);
      const data = expectData(snap.data());
      expect(data['congregationId']).toBe(seed.ids.congregation);
      expect(data['createdBy']).toBe(seed.ids.adminUser);
      expect(data['id']).toBe(designationId); // id embedded in the body
      expect(data['createdAt']).toBeTruthy();
      expect(data['settings']?.['shouldDesignationBlockAfterExpired']).toBe(true);
    }).toPass();
  });

  // The five-entry cap is intentional; the defect assertion concerns slicing an unordered read.
  test('UC-ASSIGN-16 — embedded snapshot: status PENDING, recentHistory stripped, history capped at 5 (⚠ defect)', async ({
    authenticatedPage,
    seed,
    db,
  }) => {
    // A territory with 6 visit docs → embedded history sliced to 5 from an unordered read.
    const sixVisits = Array.from({ length: 6 }, (_, i) =>
      seed.factories.buildVisitHistory({
        date: new Date(Date.UTC(2024, 0, 15 - i)),
        visitOutcome: VisitOutcomeEnum.SPOKE,
      }),
    );
    const territoryId = `t-six-${Math.random().toString(36).slice(2, 8)}`;
    const territory = seed.factories.buildTerritory({
      id: territoryId,
      congregationId: seed.ids.congregation,
      city: 'São Paulo',
      address: 'Rua Seis Visitas, 6',
      history: sixVisits,
    });
    await seed.write({ territories: [territory] });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await assignPage.check('Rua Seis Visitas, 6');

    const { sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const designationId = designationIdFromShareUrl(sharedUrl);

    await expect(async () => {
      const data = await db.getDoc(db.collections.designations, designationId);
      const embedded = data?.['territories'] as Array<Record<string, unknown>>;
      expect(embedded).toHaveLength(1);
      expect(embedded[0]['id']).toBe(territoryId);
      expect(embedded[0]['status']).toBe('PENDING');
      expect(embedded[0]['recentHistory']).toBeUndefined();
      // ⚠ Weak contract: embedded history is capped at 5, sliced from an unordered read.
      expect((embedded[0]['history'] as unknown[]).length).toBe(5);
    }).toPass();
  });

  test('UC-ASSIGN-17 — two designations from overlapping territory sets persist independently', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);

    // D1: seed-territory-1 + seed-territory-3.
    await assignPage.goto();
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await assignPage.check('Rua Harmonia, 300 - Vila Madalena');
    const cap1 = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const d1 = designationIdFromShareUrl(cap1.sharedUrl);

    // Stopping the active session closes the header so previously assigned territories become tickable in a new cycle.
    await assignPage.stopButton.click();
    const confirmDialog = new ConfirmDialogPage(authenticatedPage);
    await expect(confirmDialog.dialog).toBeVisible();
    await confirmDialog.confirm();
    await expect(assignPage.assignedCount).toHaveText('Nenhuma designação em andamento');

    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await assignPage.selectCity('Osasco');
    await assignPage.check('Av. dos Autonomistas, 1200 - Centro');
    const cap2 = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const d2 = designationIdFromShareUrl(cap2.sharedUrl);

    const ids = (territories: Array<Record<string, unknown>>) => new Set(territories.map((t) => t['id']));
    const d1doc = await db.getDoc(db.collections.designations, d1);
    const d2doc = await db.getDoc(db.collections.designations, d2);
    expect(Array.from(ids(d1doc?.['territories'] as Array<Record<string, unknown>>)).sort()).toEqual(
      ['seed-territory-1', 'seed-territory-3'].sort(),
    );
    expect(Array.from(ids(d2doc?.['territories'] as Array<Record<string, unknown>>)).sort()).toEqual(
      ['seed-territory-1', 'seed-territory-2'].sort(),
    );
    // Collection grew by 2 (baseline 1 → 3).
    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(3);
  });

  test('UC-ASSIGN-18 — Firestore `in`-query internal batching at 10 (35-territory designation)', async ({
    seed,
    db,
    authenticatedPage,
  }) => {
    // Seed 35 territories in a dedicated city.
    const city = 'Campinas';
    await db.firestore
      .collection(db.collections.congregations)
      .doc(seed.ids.congregation)
      .update({ cities: ['São Paulo', 'Osasco', city] });

    const territories = Array.from({ length: 35 }, (_, i) =>
      seed.factories.buildTerritory({
        congregationId: seed.ids.congregation,
        city,
        address: `Rua Campinas, ${i + 1}`,
        history: [],
      }),
    );
    await seed.write({ territories });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await assignPage.selectCity(city);
    await expect(assignPage.checkboxes).toHaveCount(35);

    // Tick all 35.
    const count = await assignPage.checkboxes.count();
    for (let i = 0; i < count; i++) {
      await assignPage.checkboxes.nth(i).click();
    }

    const { sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const designationId = designationIdFromShareUrl(sharedUrl);

    await expect(async () => {
      const data = await db.getDoc(db.collections.designations, designationId);
      expect((data?.['territories'] as unknown[]).length).toBe(35);
    }).toPass();
  });

  test('UC-ASSIGN-19 — share link is location.origin + /work/{id} wrapped in a whatsapp deep link (⚠ defect)', async ({
    db,
    authenticatedPage,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');

    const { whatsappUrl, sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());

    expect(whatsappUrl).toContain('whatsapp://send?text=');
    // The shared URL is built from the browser's location.origin, not environment.baseUrl.
    const origin = new URL(authenticatedPage.url()).origin;
    expect(sharedUrl.startsWith(`${origin}/work/`)).toBe(true);

    const designationId = designationIdFromShareUrl(sharedUrl);
    // The {id} segment matches the persisted designation's id.
    await expect(async () => {
      const data = await db.getDoc(db.collections.designations, designationId);
      expect(data?.['id']).toBe(designationId);
    }).toPass();
  });

  // Known UX gap: completed designations cannot be copied from this flow (UC-ASSIGN-20).
  test('UC-ASSIGN-20 — there is no clipboard/copy affordance on this screen (⚠ gap)', async ({ authenticatedPage }) => {
    // Grant clipboard permissions so a copy would be observable if it existed.
    await authenticatedPage.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    const { sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());

    // No "copy" button exists anywhere during/after the share flow.
    await expect(authenticatedPage.getByRole('button', { name: /copiar|copy/i })).toHaveCount(0);
    // The clipboard was not written — only the whatsapp share link exists.
    const clipboard = await authenticatedPage.evaluate(() =>
      navigator.clipboard
        .readText()
        .then((t) => t)
        .catch(() => ''),
    );
    expect(clipboard).toBe('');
    expect(sharedUrl).toContain('/work/');
  });

  test('UC-ASSIGN-25 — expanding an assigned territory and tapping Reenviar re-shares its designation', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Create designation D1 with two territories.
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await assignPage.check('Rua Harmonia, 300 - Vila Madalena');
    const cap1 = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const d1 = designationIdFromShareUrl(cap1.sharedUrl);

    // Both submitted rows render checked-and-disabled, without the old tap-to-share hint.
    const assignedRow = assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros');
    await expect(assignedRow).toHaveClass(/territory-checkbox--disabled/);
    await expect(assignedRow).not.toHaveAttribute('title');
    await expect.poll(() => assignPage.isChecked('Rua das Acácias, 45 - Pinheiros')).toBe(true);
    await expect(assignPage.checkboxByAddress('Rua Harmonia, 300 - Vila Madalena')).toHaveClass(
      /territory-checkbox--disabled/,
    );

    // Tapping the assigned card body no longer shares nor toggles the checkbox.
    await recordWindowOpen(authenticatedPage);
    await tapAtCenter(authenticatedPage, assignedRow.locator('.territory-checkbox__title'));
    expect(await recordedOpenUrls(authenticatedPage)).toEqual([]);
    await expect.poll(() => assignPage.isChecked('Rua das Acácias, 45 - Pinheiros')).toBe(true);

    // Expanding and clicking Reenviar re-shares the SAME designation — no new doc.
    await assignedRow.getByTestId('assign-territory-expand').click();
    const resendRow = assignedRow.getByTestId('assign-territory-resend');
    await expect(resendRow).toContainText('Reenviar');
    const cap2 = await captureWhatsAppPopup(authenticatedPage, () => resendRow.click());
    expect(cap2.whatsappUrl).toContain('whatsapp://send?text=');
    expect(cap2.sharedUrl.endsWith(`/work/${d1}`)).toBe(true);
    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(2);

    // The row stays checked-and-disabled after re-sharing.
    await expect(assignedRow).toHaveClass(/territory-checkbox--disabled/);
    await expect.poll(() => assignPage.isChecked('Rua das Acácias, 45 - Pinheiros')).toBe(true);
  });

  test('UC-ASSIGN-25 — card body, note text, note editor and history never re-share on an assigned row', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());

    const assignedRow = assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros');
    await expect(assignedRow).toHaveClass(/territory-checkbox--disabled/);

    await recordWindowOpen(authenticatedPage);
    await tapAtCenter(authenticatedPage, assignedRow.locator('.territory-checkbox__title'));
    await assignedRow.getByTestId('assign-territory-expand').click();
    await assignedRow.getByTestId('assign-territory-note-edit').click();
    const input = assignedRow.getByTestId('assign-territory-note-input');
    await expect(input).toBeFocused();
    await input.click();
    await input.fill('Portão lateral, tocar a campainha');

    await assignedRow.getByTestId('assign-territory-note-edit').click();
    await tapAtCenter(authenticatedPage, assignedRow.locator('.territory-personal-note__text'));
    await assignedRow.getByTestId('assign-territory-history').click();
    await expect(authenticatedPage.getByTestId('history-dialog')).toBeVisible();
    await authenticatedPage.getByTestId('history-dialog-close').click();

    expect(await recordedOpenUrls(authenticatedPage)).toEqual([]);
    await expect(assignedRow).toHaveClass(/territory-checkbox--disabled/);
    await expect.poll(() => assignPage.isChecked('Rua das Acácias, 45 - Pinheiros')).toBe(true);
    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(2);
  });

  test('UC-ASSIGN-25 — read-only note text on an unassigned expanded row toggles selection; note editor does not', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    const baselineDesignations = await db.getCollectionDocs(db.collections.designations);

    const row = assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros');
    await row.getByTestId('assign-territory-expand').click();
    await expect(row.locator('.territory-personal-note__text')).toBeVisible();
    await expect(row.getByTestId('assign-territory-resend')).toHaveCount(0);

    await row.locator('.territory-personal-note__text').click();
    await expect.poll(() => assignPage.isChecked('Rua das Acácias, 45 - Pinheiros')).toBe(true);

    await row.getByTestId('assign-territory-note-edit').click();
    const input = row.getByTestId('assign-territory-note-input');
    await expect(input).toBeFocused();
    await input.fill('Portão verde');
    await input.click();
    await expect(row.locator('input[type="checkbox"]')).toBeChecked();

    await row.getByTestId('assign-territory-note-edit').click();
    await row.locator('.territory-personal-note__text').click();
    await expect.poll(() => assignPage.isChecked('Rua das Acácias, 45 - Pinheiros')).toBe(false);

    // Only local selection changed — submitting is what creates designations.
    expect(await db.getCollectionDocs(db.collections.designations)).toEqual(baselineDesignations);
  });

  test('UC-ASSIGN-26 — Maps and the history row on an assigned row keep their behavior; assigned icon is dimmed', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Assign one territory (seeded territories all carry a mapsLink + visit history).
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());

    const assignedRow = assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros');
    await expect(assignedRow).toHaveClass(/territory-checkbox--disabled/);

    // Reset the recorder so only the button clicks below are captured.
    await recordWindowOpen(authenticatedPage);

    // Maps button: still opens Google Maps, never a WhatsApp share.
    await assignedRow.locator('button').first().click();
    const afterMaps = await recordedOpenUrls(authenticatedPage);
    expect(afterMaps.some((url) => url.includes('maps.google.com'))).toBe(true);
    expect(afterMaps.some((url) => url.startsWith('whatsapp://'))).toBe(false);

    // History: the chevron expands the row, whose history row opens the visit history dialog.
    await assignedRow.getByTestId('assign-territory-expand').click();
    await assignedRow.getByTestId('assign-territory-history').click();
    await expect(authenticatedPage.getByTestId('history-dialog')).toBeVisible();
    const afterHistory = await recordedOpenUrls(authenticatedPage);
    expect(afterHistory.some((url) => url.startsWith('whatsapp://'))).toBe(false);

    // Dark mode: the assigned icon uses the disabled tone while selectable rows keep full contrast.
    await authenticatedPage.emulateMedia({ colorScheme: 'dark' });
    await expect(authenticatedPage.locator('html')).toHaveAttribute('data-resolved-theme', 'dark');
    const assignedIconColor = await assignedRow
      .locator('.territory-checkbox__icon')
      .evaluate((el) => getComputedStyle(el).color);
    expect(assignedIconColor).toBe('rgba(255, 255, 255, 0.38)');
    const selectableRow = assignPage.checkboxByAddress('Rua Harmonia, 300 - Vila Madalena');
    const selectableIconColor = await selectableRow
      .locator('.territory-checkbox__icon')
      .evaluate((el) => getComputedStyle(el).color);
    expect(selectableIconColor).toBe('rgba(255, 255, 255, 0.87)');

    expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(2);
  });

  test('UC-ASSIGN-22 — authorised roles reach /territories/assign; APP_ADMIN bypasses the role list', async ({
    signInAs,
    page,
  }) => {
    const roles = ['admin', 'elder', 'organizer', 'superintendent', 'app_admin'] as const;
    for (const role of roles) {
      await signInAs(role);
      const assignPage = new AssignTerritoriesPage(page);
      await assignPage.goto();
      await expect(assignPage.heading).toHaveText('Designar Território');
    }
  });

  test('UC-ASSIGN-27 — Resume after reload/navigation: active session hydrated in dock, stop button enabled, Reenviar row re-shares link', async ({
    authenticatedPage,
    seed,
    db,
  }) => {
    // Preconditions: an IN_PROGRESS designations_header for seed-congregation + 1 designation with designationHeaderId
    const header = seed.factories.buildDesignationsHeader({
      congregationId: seed.ids.congregation,
      status: DesignationsHeaderStatusEnum.IN_PROGRESS,
      createdBy: seed.ids.adminUser,
    });
    const designation = seed.factories.buildDesignation({
      congregationId: seed.ids.congregation,
      designationHeaderId: header.id,
      territories: [
        seed.factories.buildDesignationTerritory({
          id: 'seed-territory-1',
          address: 'Rua das Acácias, 45 - Pinheiros',
          city: 'São Paulo',
        }),
      ],
    });
    await seed.write({
      designationsHeaders: [header],
      designations: [designation],
    });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Dock reflects the active session with 1 territory assigned.
    await expect(assignPage.dock).toBeVisible();
    await expect(assignPage.assignedCount).toHaveText('1 já designado');
    await expect(assignPage.stopButton).toBeEnabled();

    // Already-assigned territory is rendered checked-and-disabled.
    const assignedRow = assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros');
    await expect(assignedRow).toHaveClass(/territory-checkbox--disabled/);
    await expect.poll(() => assignPage.isChecked('Rua das Acácias, 45 - Pinheiros')).toBe(true);

    // Expanding and clicking Reenviar re-shares its WhatsApp link.
    await assignedRow.getByTestId('assign-territory-expand').click();
    const { sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () =>
      assignedRow.getByTestId('assign-territory-resend').click(),
    );
    expect(sharedUrl).toContain(`/work/${designation.id}`);

    // Survives full page reload.
    await authenticatedPage.reload();
    await assignPage.heading.waitFor();
    await expect(assignPage.assignedCount).toHaveText('1 já designado');
    await expect(assignPage.stopButton).toBeEnabled();
    await expect(assignedRow).toHaveClass(/territory-checkbox--disabled/);

    // Reenviar keeps pointing at the hydrated designation after a reload.
    await assignedRow.getByTestId('assign-territory-expand').click();
    const afterReload = await captureWhatsAppPopup(authenticatedPage, () =>
      assignedRow.getByTestId('assign-territory-resend').click(),
    );
    expect(afterReload.sharedUrl).toContain(`/work/${designation.id}`);

    // Persistence: read-only, header remains IN_PROGRESS.
    const storedHeader = await db.getDoc(db.collections.designations_header, header.id);
    expect(storedHeader?.['status']).toBe(DesignationsHeaderStatusEnum.IN_PROGRESS);
  });

  test('UC-ASSIGN-28 — Multi-submission cycle attaches multiple designations to the same header', async ({
    authenticatedPage,
    db,
    seed,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Initial state: no active session.
    await expect(assignPage.assignedCount).toHaveText('Nenhuma designação em andamento');
    await expect(assignPage.stopButton).toBeDisabled();
    await expect(assignPage.selectedCount).toHaveText('0');
    await expect(assignPage.selectedText).toHaveText('Selecionado');

    // First submission: Rua das Acácias, 45 - Pinheiros.
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await expect(assignPage.selectedCount).toHaveText('1');
    await expect(assignPage.selectedText).toHaveText('Selecionado');
    const { sharedUrl: share1 } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.submitButton.click());
    const d1Id = designationIdFromShareUrl(share1);

    // Dock updates: 1 assigned, stop enabled, cart cleared.
    await expect(assignPage.assignedCount).toHaveText('1 já designado');
    await expect(assignPage.stopButton).toBeEnabled();
    await expect(assignPage.selectedCount).toHaveText('0');

    // Second submission: Rua Harmonia, 300 - Vila Madalena.
    await assignPage.check('Rua Harmonia, 300 - Vila Madalena');
    await expect(assignPage.selectedCount).toHaveText('1');
    const { sharedUrl: share2 } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.submitButton.click());
    const d2Id = designationIdFromShareUrl(share2);

    // Dock updates: 2 assigned, stop remains enabled.
    await expect(assignPage.assignedCount).toHaveText('2 já designados');
    await expect(assignPage.stopButton).toBeEnabled();

    // Persistence: exactly ONE designations_header created, IN_PROGRESS, createdBy admin.
    const allHeaders = await db.getCollectionDocs(db.collections.designations_header);
    expect(allHeaders).toHaveLength(1);
    const activeHeader = allHeaders[0];
    expect(activeHeader['status']).toBe(DesignationsHeaderStatusEnum.IN_PROGRESS);
    expect(activeHeader['congregationId']).toBe(seed.ids.congregation);
    expect(activeHeader['createdBy']).toBe(seed.ids.adminUser);

    // Both designations point to the same header.
    const storedD1 = await db.getDoc(db.collections.designations, d1Id);
    const storedD2 = await db.getDoc(db.collections.designations, d2Id);
    expect(storedD1?.['designationHeaderId']).toBe(activeHeader['id']);
    expect(storedD2?.['designationHeaderId']).toBe(activeHeader['id']);
  });

  test('UC-ASSIGN-29 — Manual Stop closes the header and allows starting a new session', async ({
    authenticatedPage,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Create an active session by submitting Rua das Acácias.
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await captureWhatsAppPopup(authenticatedPage, () => assignPage.submitButton.click());
    await expect(assignPage.assignedCount).toHaveText('1 já designado');
    await expect(assignPage.stopButton).toBeEnabled();

    const headersBeforeStop = await db.getCollectionDocs(db.collections.designations_header);
    expect(headersBeforeStop).toHaveLength(1);
    const headerId1 = headersBeforeStop[0]['id'];

    // 1. Click Stop -> Confirmation dialog opens with verbatim copy and HTML midnight note.
    await assignPage.stopButton.click();
    const confirmDialog = new ConfirmDialogPage(authenticatedPage);
    await expect(confirmDialog.dialog).toBeVisible();
    await expect(confirmDialog.title).toHaveText(/Encerrar [Dd]esignações\?/);
    await expect(
      authenticatedPage.getByText(
        'Isso encerra a sessão atual de designação. Os territórios já designados continuam disponíveis para os publicadores trabalharem normalmente.',
      ),
    ).toBeVisible();
    await expect(
      authenticatedPage.getByText(
        'As sessões de designação são encerradas automaticamente todos os dias à meia-noite.',
      ),
    ).toBeVisible();

    // 2. Cancel -> Dialog closes, session remains active.
    await confirmDialog.cancel();
    await expect(confirmDialog.dialog).toBeHidden();
    await expect(assignPage.stopButton).toBeEnabled();
    await expect(assignPage.assignedCount).toHaveText('1 já designado');

    // 3. Confirm -> Header closed, dock resets to empty state, toast displayed.
    await assignPage.stopButton.click();
    await expect(confirmDialog.dialog).toBeVisible();
    await confirmDialog.confirm();

    const toast = new ToastPage(authenticatedPage);
    await toast.expectText('Designações em andamento encerradas com sucesso.');

    await expect(assignPage.stopButton).toBeDisabled();
    await expect(assignPage.assignedCount).toHaveText('Nenhuma designação em andamento');

    // Previously assigned territory row is tickable again.
    const row = assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros');
    await expect(row).not.toHaveClass(/territory-checkbox--disabled/);

    // Persistence: the old header is now DONE, closedBy USER, closedAt set.
    const closedHeader = await db.getDoc(db.collections.designations_header, headerId1);
    expect(closedHeader?.['status']).toBe(DesignationsHeaderStatusEnum.DONE);
    expect(closedHeader?.['closedBy']).toBe(DesignationsHeaderClosedByEnum.USER);
    expect(closedHeader?.['closedAt']).toBeDefined();

    // 4. Starting a new assignment creates a fresh header.
    await assignPage.check('Rua Harmonia, 300 - Vila Madalena');
    const { sharedUrl: share2 } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.submitButton.click());
    const d2Id = designationIdFromShareUrl(share2);

    await expect(assignPage.assignedCount).toHaveText('1 já designado');
    const allHeaders = await db.getCollectionDocs(db.collections.designations_header);
    expect(allHeaders).toHaveLength(2);

    const activeHeaders = allHeaders.filter((h) => h['status'] === DesignationsHeaderStatusEnum.IN_PROGRESS);
    expect(activeHeaders).toHaveLength(1);
    const newHeaderId = activeHeaders[0]['id'];
    expect(newHeaderId).not.toBe(headerId1);

    const storedD2 = await db.getDoc(db.collections.designations, d2Id);
    expect(storedD2?.['designationHeaderId']).toBe(newHeaderId);
  });

  test('UC-ASSIGN-30 — Selection cart survives navigation and prunes territories assigned concurrently', async ({
    authenticatedPage,
    seed,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    // Select 2 territories into cart (São Paulo has Rua das Acácias and Rua Harmonia).
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    await assignPage.check('Rua Harmonia, 300 - Vila Madalena');
    await expect(assignPage.selectedCount).toHaveText('2');
    await expect(assignPage.selectedText).toHaveText('Selecionados');

    // Navigate away client-side to /profile.
    await authenticatedPage.locator('#profile-link').click();
    await expect(authenticatedPage).toHaveURL(/\/profile/);

    // Concurrently, another user assigns Rua das Acácias into an active header.
    const foreignHeader = seed.factories.buildDesignationsHeader({
      congregationId: seed.ids.congregation,
      status: DesignationsHeaderStatusEnum.IN_PROGRESS,
      createdBy: 'another-admin',
    });
    const foreignDesignation = seed.factories.buildDesignation({
      congregationId: seed.ids.congregation,
      designationHeaderId: foreignHeader.id,
      territories: [
        seed.factories.buildDesignationTerritory({
          id: 'seed-territory-1',
          address: 'Rua das Acácias, 45 - Pinheiros',
          city: 'São Paulo',
        }),
      ],
    });
    await seed.write({
      designationsHeaders: [foreignHeader],
      designations: [foreignDesignation],
    });

    // Navigate back to /territories/assign via browser back (client-side popstate).
    await authenticatedPage.goBack();
    await assignPage.heading.waitFor();

    // Active session is loaded: dock shows 1 already assigned territory.
    await expect(assignPage.assignedCount).toHaveText('1 já designado');

    // Rua das Acácias was pruned from cart and rendered disabled (already assigned).
    const prunedRow = assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros');
    await expect(prunedRow).toHaveClass(/territory-checkbox--disabled/);

    // Rua Harmonia remains selected in cart.
    await expect.poll(() => assignPage.isChecked('Rua Harmonia, 300 - Vila Madalena')).toBe(true);
    await expect(assignPage.selectedCount).toHaveText('1');
    await expect(assignPage.selectedText).toHaveText('Selecionado');
    await expect(assignPage.submitButton).toBeEnabled();

    // Submitting creates a designation containing ONLY the remaining cart territory.
    const { sharedUrl } = await captureWhatsAppPopup(authenticatedPage, () => assignPage.submitButton.click());
    const newDesigId = designationIdFromShareUrl(sharedUrl);

    const storedDesig = await db.getDoc(db.collections.designations, newDesigId);
    expect(storedDesig?.['designationHeaderId']).toBe(foreignHeader.id);
    const territoriesInDesig = storedDesig?.['territories'] as Array<Record<string, unknown>>;
    expect(territoriesInDesig).toHaveLength(1);
    expect(territoriesInDesig[0]['id']).toBe('seed-territory-3');

    // Dock counter badge resets to 0 and assigned count is now 2.
    await expect(assignPage.selectedCount).toHaveText('0');
    await expect(assignPage.assignedCount).toHaveText('2 já designados');
  });
});

test.describe('Assign progress registration', () => {
  test.use({ role: 'admin' });

  test('UC-ASSIGN-32 — Each submission registers its designation in the shared progress document', async ({
    authenticatedPage,
    seed,
    db,
  }) => {
    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await assignPage.check('Rua das Acácias, 45 - Pinheiros');
    const firstShare = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const firstId = designationIdFromShareUrl(firstShare.sharedUrl);
    const firstDesignation = await db.getDoc(db.collections.designations, firstId);
    const headerId = firstDesignation?.['designationHeaderId'] as string;
    const progressRef = db.firestore
      .collection(db.collections.designations_header)
      .doc(headerId)
      .collection('progress')
      .doc('summary');

    await expect
      .poll(async () => {
        const snapshot = await progressRef.get();
        const data = snapshot.data();
        return data?.['designations']?.[firstId]?.['territoriesTotal'];
      })
      .toBe(1);
    const firstProgress = (await progressRef.get()).data();
    expect(firstProgress?.['congregationId']).toBe(seed.ids.congregation);
    expect(firstProgress?.['headerId']).toBe(headerId);
    expect(firstProgress?.['expireAt']).toBeTruthy();

    await assignPage.selectCity('Osasco');
    await assignPage.check('Av. dos Autonomistas, 1200 - Centro');
    const secondShare = await captureWhatsAppPopup(authenticatedPage, () => assignPage.fab.click());
    const secondId = designationIdFromShareUrl(secondShare.sharedUrl);
    await expect
      .poll(async () => {
        const snapshot = await progressRef.get();
        const data = snapshot.data();
        return Object.keys(data?.['designations'] ?? {}).length;
      })
      .toBe(2);
    expect((await progressRef.get()).data()?.['designations']?.[secondId]?.['territoriesTotal']).toBe(1);
  });
});

// ─── Row details & Personal Note ─────────────────────────────────────────────

/** Personal Notes never reach the server, so a test writes them into the device notebook's localStorage and reloads. */
async function writePersonalNotes(page: Page, notes: Record<string, string>): Promise<void> {
  await writeStoredNotes(page, notes);
  // Reload so an already-expanded row re-reads the seeded notebook.
  await page.reload();
}

test.describe('Assign territories — row details & Personal Note', () => {
  test.use({ role: 'admin' });

  const NO_VISITS_ADDRESS = 'Rua Sem Visitas, 10';

  test('UC-ASSIGN-22 — every row has a chevron; details always show Personal Note and show history only with visits', async ({
    authenticatedPage,
    seed,
  }) => {
    const noVisits = seed.factories.buildTerritory({
      congregationId: seed.ids.congregation,
      city: 'São Paulo',
      address: NO_VISITS_ADDRESS,
      history: [],
    });
    await seed.write({ territories: [noVisits] });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();

    const withoutNoteOrVisits = assignPage.checkboxByAddress(NO_VISITS_ADDRESS);
    const withVisits = assignPage.checkboxByAddress('Rua das Acácias, 45 - Pinheiros');
    await expect(withoutNoteOrVisits.getByTestId('assign-territory-expand')).toHaveCount(1);
    await expect(withVisits.getByTestId('assign-territory-expand')).toHaveCount(1);

    // No note and no visits: placeholder in the note row, no history row.
    await withoutNoteOrVisits.getByTestId('assign-territory-expand').click();
    await expect(withoutNoteOrVisits.getByTestId('assign-territory-note')).toContainText(
      'Adicione uma nota pessoal sobre este território.',
    );
    await expect(withoutNoteOrVisits.getByTestId('assign-territory-history')).toHaveCount(0);
    await withoutNoteOrVisits.getByTestId('assign-territory-expand').click();

    // Visits expand to both the Personal Note row and the history row.
    await withVisits.getByTestId('assign-territory-expand').click();
    await expect(withVisits.getByTestId('assign-territory-note')).toBeVisible();
    await expect(withVisits.getByTestId('assign-territory-history')).toBeVisible();
    await withVisits.getByTestId('assign-territory-expand').click();

    // Once written, the Personal Note replaces the placeholder without bringing a history row.
    await writePersonalNotes(authenticatedPage, { [noVisits.id]: 'Portão verde' });
    await expect(assignPage.list).toBeVisible();

    await withoutNoteOrVisits.getByTestId('assign-territory-expand').click();
    await expect(withoutNoteOrVisits.getByTestId('assign-territory-note')).toContainText('Portão verde');
    await expect(withoutNoteOrVisits.getByTestId('assign-territory-history')).toHaveCount(0);
  });

  test('UC-ASSIGN-33 — an edited note is saved on the device one second after the last keystroke and survives a reload', async ({
    authenticatedPage,
    seed,
    db,
  }) => {
    const territory = seed.factories.buildTerritory({
      congregationId: seed.ids.congregation,
      city: 'São Paulo',
      address: NO_VISITS_ADDRESS,
      history: [],
    });
    await seed.write({ territories: [territory] });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await writePersonalNotes(authenticatedPage, { [territory.id]: 'Portão verde' });
    await expect(assignPage.list).toBeVisible();

    const row = assignPage.checkboxByAddress(NO_VISITS_ADDRESS);
    await row.getByTestId('assign-territory-expand').click();
    await row.getByTestId('assign-territory-note-edit').click();

    const input = row.getByTestId('assign-territory-note-input');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('Portão verde');

    const edited = 'Portão verde, tocar a campainha duas vezes';
    await input.fill(edited);

    // The debounced save keeps the note in the notebook only — Firestore holds no note.
    await expect.poll(async () => (await storedNotes(authenticatedPage))[territory.id]?.text).toBe(edited);
    expect((await db.getDoc(db.collections.territories, territory.id))?.['personalNote']).toBeUndefined();

    await authenticatedPage.reload();
    await expect(assignPage.list).toBeVisible();
    await row.getByTestId('assign-territory-expand').click();
    await expect(row.getByTestId('assign-territory-note')).toContainText(edited);
    await expect(row.getByTestId('assign-territory-note-input')).toHaveCount(0);
  });

  test('UC-ASSIGN-33 — clearing the note removes it and shows the placeholder while keeping the chevron', async ({
    authenticatedPage,
    seed,
  }) => {
    const territory = seed.factories.buildTerritory({
      congregationId: seed.ids.congregation,
      city: 'São Paulo',
      address: NO_VISITS_ADDRESS,
      history: [],
    });
    await seed.write({ territories: [territory] });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await writePersonalNotes(authenticatedPage, { [territory.id]: 'Portão verde' });
    await expect(assignPage.list).toBeVisible();

    const row = assignPage.checkboxByAddress(NO_VISITS_ADDRESS);
    await row.getByTestId('assign-territory-expand').click();
    await row.getByTestId('assign-territory-note-edit').click();
    await row.getByTestId('assign-territory-note-input').fill('');

    await expect.poll(async () => Object.keys(await storedNotes(authenticatedPage))).not.toContain(territory.id);

    // The editor stays open while the note is empty; leaving it shows the placeholder and keeps the chevron.
    await expect(row.getByTestId('assign-territory-note-input')).toHaveValue('');
    await row.getByTestId('assign-territory-note-edit').click();
    await expect(row.getByTestId('assign-territory-note')).toContainText(
      'Adicione uma nota pessoal sobre este território.',
    );
    await expect(row.getByTestId('assign-territory-expand')).toHaveCount(1);
    await expect(row.getByTestId('assign-territory-history')).toHaveCount(0);
  });

  test('UC-ASSIGN-33 — collapsing the section leaves the editor', async ({ authenticatedPage, seed }) => {
    const territory = seed.factories.buildTerritory({
      congregationId: seed.ids.congregation,
      city: 'São Paulo',
      address: NO_VISITS_ADDRESS,
      history: [],
    });
    await seed.write({ territories: [territory] });

    const assignPage = new AssignTerritoriesPage(authenticatedPage);
    await assignPage.goto();
    await writePersonalNotes(authenticatedPage, { [territory.id]: 'Portão verde' });
    await expect(assignPage.list).toBeVisible();

    const row = assignPage.checkboxByAddress(NO_VISITS_ADDRESS);
    await row.getByTestId('assign-territory-expand').click();
    await row.getByTestId('assign-territory-note-edit').click();
    await expect(row.getByTestId('assign-territory-note-input')).toBeVisible();

    const chevron = row.getByTestId('assign-territory-expand');
    await chevron.click();
    await expect(chevron).toHaveAttribute('aria-expanded', 'false');
    await chevron.click();

    await expect(row.getByTestId('assign-territory-note-input')).toHaveCount(0);
    await expect(row.getByTestId('assign-territory-note')).toContainText('Portão verde');
  });
});
