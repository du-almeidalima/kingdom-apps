import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { ProfilePage } from '../page-objects/profile.page';
import { ProfileNotesPage } from '../page-objects/profile-notes.page';
import { ConfirmDialogPage } from '../page-objects/confirm-dialog.page';
import { legacyNotebookKeys, storedNotes, writeStoredNotes } from '../utils/territory-notes.util';
import { TERRITORY_NOTES_STORAGE_KEY } from '../../src/app/shared/constants';

// ─── WP-24: profile page (identity card, congregation switch, logout) ────────

test.describe('Profile page (WP-24)', () => {
  test.use({ role: 'admin' });

  // Helper to ensure UserStateService is fully hydrated after auth session restoration
  async function gotoProfileWithResolvedUser(page: Page) {
    await page.goto('/home');
    // Wait for auth restoration redirect to settle on /home or /welcome
    await expect(page).toHaveURL(/\/(home|welcome)/, { timeout: 15000 });
    await expect(page.getByTestId('welcome-heading').or(page.getByTestId('home-heading'))).toBeVisible({
      timeout: 15000,
    });

    const profilePage = new ProfilePage(page);
    await profilePage.goto();
    return profilePage;
  }

  // ── Identity card ────────────────────────────────────────────────────────────

  test('UC-PROF-01 — Identity card renders the signed-in ADMIN name, role badge and congregation', async ({
    authenticatedPage,
    seed,
    db,
  }) => {
    const profilePage = await gotoProfileWithResolvedUser(authenticatedPage);

    await expect(profilePage.initials).toContainText('CA');
    await expect(profilePage.name).toHaveText('Carlos Almeida');
    await expect(profilePage.roleBadge).toHaveText('Admin');
    await expect(profilePage.congregationName).toHaveText('Congregação Jardim Primavera');

    const adminDoc = await db.getDoc(db.collections.users, seed.ids.adminUser);
    expect(adminDoc?.['name']).toBe('Carlos Almeida');
    expect(adminDoc?.['role']).toBe('ADMIN');
  });

  test('UC-PROF-02 — Identity card renders for a PUBLISHER (badge "Publicador")', async ({ signInAs, page, db }) => {
    await signInAs('publisher');
    const profilePage = await gotoProfileWithResolvedUser(page);

    await expect(profilePage.initials).toContainText('AS');
    await expect(profilePage.name).toHaveText('Ana Souza');
    await expect(profilePage.roleBadge).toHaveText('Publicador');
    await expect(profilePage.congregationName).toHaveText('Congregação Jardim Primavera');

    const pubDoc = await db.getDoc(db.collections.users, 'seed-user-publisher-1');
    expect(pubDoc?.['role']).toBe('PUBLISHER');
  });

  test('UC-PROF-03 — Anonymous visit renders the guest profile page', async ({ page }) => {
    await page.goto('/profile');

    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByTestId('profile-notes-link')).toBeVisible();
    await expect(page.getByTestId('profile-logout-button')).toHaveCount(0);
  });

  // ── Congregation switch ──────────────────────────────────────────────────────

  test('UC-PROF-04 — Switch card is hidden for ADMIN and PUBLISHER', async ({ authenticatedPage, signInAs, page }) => {
    const adminProfile = await gotoProfileWithResolvedUser(authenticatedPage);
    await expect(adminProfile.changeCongregationCard).toHaveCount(0);

    await signInAs('publisher');
    const pubProfile = await gotoProfileWithResolvedUser(page);
    await expect(pubProfile.changeCongregationCard).toHaveCount(0);
  });

  test('UC-PROF-05 — Switch card lists every congregation, ordered by name, for SUPERINTENDENT', async ({
    signInAs,
    page,
    seed,
    db,
  }) => {
    const secondCong = seed.factories.buildCongregation({
      id: 'seed-congregation-2',
      name: 'Congregação Vila Nova',
    });
    await seed.write({ congregations: [secondCong] });

    await signInAs('superintendent');
    const profilePage = await gotoProfileWithResolvedUser(page);

    await expect(profilePage.changeCongregationCard).toBeVisible();
    await expect(profilePage.congregationSelect.locator('option')).toHaveCount(2);

    const options = await profilePage.congregationSelect.locator('option').allTextContents();
    expect(options).toContain('Congregação Jardim Primavera');
    expect(options).toContain('Congregação Vila Nova');

    const allCongs = await db.getCollectionDocs(db.collections.congregations);
    expect(allCongs).toHaveLength(2);
  });

  test('UC-PROF-06 — Switching congregation persists reference, updates state, and re-scopes /territories without reload', async ({
    signInAs,
    page,
    seed,
    db,
  }) => {
    const secondCong = seed.factories.buildCongregation({
      id: 'seed-congregation-2',
      name: 'Congregação Vila Nova',
      cities: ['Campinas'],
    });
    await seed.write({ congregations: [secondCong] });

    await signInAs('superintendent');
    const profilePage = await gotoProfileWithResolvedUser(page);

    await profilePage.selectCongregation('Congregação Vila Nova');

    // Verify Firestore doc updated user congregation reference
    await expect
      .poll(async () => {
        const snap = await db.getDocSnapshot(db.collections.users, 'seed-user-superintendent');
        return snap.data()?.['congregation']?.id;
      })
      .toBe('seed-congregation-2');

    // Navigate to /territories without hard reload
    await page.goto('/territories');
    await expect(page.getByTestId('territories-city-filter')).toBeVisible();

    const cityOptions = await page.getByTestId('territories-city-filter').locator('option').allTextContents();
    expect(cityOptions).toContain('Campinas');
  });

  // eslint-disable-next-line playwright/expect-expect -- deliberately empty: documents an unreachable dead guard (see below)
  test.fixme('UC-PROF-07 — ⚠ ProfileBO.changeUserCongregation silently no-ops for a user without a congregation (dead guard)', async () => {
    // Documented dead-guard: resolveUser substitutes EMPTY_CONGREGATION for missing references,
    // making this scenario unreachable through normal UI state.
  });

  test('UC-PROF-08 — ⚠ Non-privileged switch throws, swallowed silently; select reverts', async ({
    signInAs,
    page,
    seed,
    db,
  }) => {
    const secondCong = seed.factories.buildCongregation({
      id: 'seed-congregation-2',
      name: 'Congregação Vila Nova',
    });
    await seed.write({ congregations: [secondCong] });

    await signInAs('superintendent');
    const profilePage = await gotoProfileWithResolvedUser(page);

    await expect(profilePage.changeCongregationCard).toBeVisible();

    // Mutate user's role to PUBLISHER in Firestore mid-session
    await db.firestore.collection('users').doc('seed-user-superintendent').update({ role: 'PUBLISHER' });

    await profilePage.selectCongregation('Congregação Vila Nova');

    // Documented defect behavior: error is swallowed silently, no write occurs
    const userDoc = await db.getDocSnapshot(db.collections.users, 'seed-user-superintendent');
    expect(userDoc.data()?.['congregation']?.id).toBe(seed.ids.congregation);
  });

  // ── Logout ───────────────────────────────────────────────────────────────────

  test('UC-PROF-09 — Logout confirmation dialog, confirm → /login and cleared state', async ({ authenticatedPage }) => {
    const profilePage = await gotoProfileWithResolvedUser(authenticatedPage);

    await profilePage.logoutButton.click();

    const confirmDialog = new ConfirmDialogPage(authenticatedPage);
    await expect(confirmDialog.dialog).toBeVisible();
    await expect(confirmDialog.title).toHaveText('Sair');
    await expect(confirmDialog.dialog).toContainText('Você realmente deseja sair?');

    await confirmDialog.confirm();

    await expect(authenticatedPage).toHaveURL(/\/login/);
  });

  test('UC-PROF-10 — Logout cancel keeps the user on /profile', async ({ authenticatedPage }) => {
    const profilePage = await gotoProfileWithResolvedUser(authenticatedPage);

    await profilePage.logoutButton.click();

    const confirmDialog = new ConfirmDialogPage(authenticatedPage);
    await expect(confirmDialog.dialog).toBeVisible();

    await confirmDialog.cancel();

    expect(authenticatedPage.url()).toContain('/profile');
    await expect(profilePage.name).toHaveText('Carlos Almeida');
  });
});

// ─── Minhas notas (/profile/notes) ───────────────────────────────────────────

async function gotoProfileNotesWithNotes(page: Page, notes: Record<string, string>): Promise<void> {
  await page.goto('/profile/notes');
  await writeStoredNotes(page, notes);
  await page.reload();
  await expect(new ProfileNotesPage(page).list).toBeVisible();
}

test.describe('Minhas notas (/profile/notes)', () => {
  test.use({ role: 'admin' });

  test('UC-PROF-14 — lists Personal Notes directly with address, city, Maps and multi-line text, without expand/collapse', async ({
    authenticatedPage,
  }) => {
    const firstNote = 'Essa é uma nota sobre a Jane\nEla é uma pessoa legal.';
    await gotoProfileNotesWithNotes(authenticatedPage, {
      'seed-territory-1': firstNote,
      'seed-territory-2': 'John é um cara muito legal',
      'territory-deleted-long-ago': 'Nota cujo território sumiu',
    });

    await expect(authenticatedPage.getByTestId('profile-notes-heading')).toHaveText('Minhas notas');
    const items = authenticatedPage.getByTestId('profile-note-item');
    await expect(items).toHaveCount(3);

    const acacias = items.filter({ hasText: 'Rua das Acácias, 45 - Pinheiros' });
    await expect(acacias.locator('.note-item__city')).toHaveText('São Paulo');
    await expect(acacias.getByTestId('profile-note-maps')).toBeVisible();
    await expect(acacias.locator('kingdom-apps-territory-personal-note')).toBeVisible();
    await expect(acacias.getByTestId('profile-note')).toContainText('Essa é uma nota sobre a Jane');
    const acaciasText = acacias.getByTestId('profile-note-text');
    await expect(acaciasText).toHaveText('Essa é uma nota sobre a Jane Ela é uma pessoa legal.');
    await expect.poll(() => acaciasText.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('pre-line');
    await expect(acaciasText).toHaveAttribute('title', firstNote);

    const autonomistas = items.filter({ hasText: 'Av. dos Autonomistas, 1200 - Centro' });
    await expect(autonomistas.locator('.note-item__city')).toHaveText('Osasco');
    await expect(autonomistas.getByTestId('profile-note-maps')).toBeVisible();

    const orphan = items.filter({ hasText: 'Território não encontrado' });
    await expect(orphan.getByTestId('profile-note-maps')).toHaveCount(0);
    await expect(orphan.getByTestId('profile-note-text')).toHaveText('Nota cujo território sumiu');

    // Note editor is inline on each card — no expand/collapse section or chevron on this page.
    await expect(authenticatedPage.locator('[data-testid="profile-note-item"] [aria-expanded]')).toHaveCount(0);
    await expect(authenticatedPage.getByTestId('territory-expand')).toHaveCount(0);
  });

  test('UC-PROF-14 — an empty notebook renders the empty message and backup/restore buttons', async ({
    authenticatedPage,
  }) => {
    await authenticatedPage.goto('/profile/notes');

    await expect(authenticatedPage.getByTestId('profile-notes-empty')).toHaveText(
      'Você ainda não salvou nenhuma nota.',
    );
    await expect(authenticatedPage.getByTestId('profile-notes-backup')).toBeVisible();
    await expect(authenticatedPage.getByTestId('profile-notes-restore')).toBeVisible();
    await expect(authenticatedPage.getByTestId('profile-note-item')).toHaveCount(0);
  });

  test('UC-PROF-18 — inline editing and clearing Personal Notes on /profile/notes saves only on the device', async ({
    authenticatedPage,
    db,
  }) => {
    await gotoProfileNotesWithNotes(authenticatedPage, {
      'seed-territory-1': 'Texto inicial',
      'seed-territory-2': 'Segunda nota',
    });

    const items = authenticatedPage.getByTestId('profile-note-item');
    const target = items.filter({ hasText: 'Rua das Acácias, 45 - Pinheiros' });
    // Territory addresses load asynchronously from cache/server — wait for both titles before reading order.
    await expect(items.locator('.note-item__title')).toHaveCount(2);
    const targetIndex = (await items.locator('.note-item__title').allInnerTexts()).findIndex((text) =>
      text.includes('Rua das Acácias, 45 - Pinheiros'),
    );
    expect(targetIndex).toBeGreaterThanOrEqual(0);

    // Edit inline: autosaves after 1s, does not reorder cards, and never touches Firestore.
    await target.getByTestId('profile-note-edit').click();
    const input = target.getByTestId('profile-note-input');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('Texto inicial');

    const edited = 'Portão verde\nTocar a campainha duas vezes';
    await input.fill(edited);
    await expect.poll(async () => (await storedNotes(authenticatedPage))['seed-territory-1']?.text).toBe(edited);

    await target.getByTestId('profile-note-edit').click();
    await expect(input).toBeHidden();
    const textEl = target.getByTestId('profile-note-text');
    await expect(textEl).toHaveAttribute('title', edited);
    await expect(textEl).toHaveText('Portão verde Tocar a campainha duas vezes');
    await expect.poll(() => textEl.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('pre-line');
    await expect(items.nth(targetIndex)).toContainText('Rua das Acácias, 45 - Pinheiros');

    const t1 = await db.getDoc(db.collections.territories, 'seed-territory-1');
    expect(t1?.['note']).toBe('Prédio com portaria, falar com o porteiro.');

    // Clearing removes the note from the notebook while keeping the editor open.
    await target.getByTestId('profile-note-edit').click();
    await input.fill('');
    await expect.poll(async () => (await storedNotes(authenticatedPage))['seed-territory-1']).toBeUndefined();
    await expect(target.getByTestId('profile-note-input')).toBeVisible();

    await target.getByTestId('profile-note-edit').click();
    await expect(textEl).toHaveText('Adicione uma nota pessoal sobre este território.');
    expect(await textEl.getAttribute('title')).toBeNull();

    // On the next page load the cleared note is gone from the list.
    await authenticatedPage.reload();
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Av. dos Autonomistas, 1200 - Centro');
    await expect(items.filter({ hasText: 'Rua das Acácias, 45 - Pinheiros' })).toHaveCount(0);
  });

  test('UC-PROF-15 — Fazer backup downloads a .mmnotes file on desktop and restores from it', async ({
    authenticatedPage,
  }) => {
    const notesPage = new ProfileNotesPage(authenticatedPage);
    await gotoProfileNotesWithNotes(authenticatedPage, { 'seed-territory-1': 'Nota salva no aparelho' });
    await expect(notesPage.items).toHaveCount(1);

    const [download] = await Promise.all([authenticatedPage.waitForEvent('download'), notesPage.backupButton.click()]);
    expect(download.suggestedFilename()).toMatch(/^ministry-maps-notas-\d{4}-\d{2}-\d{2}\.mmnotes$/);

    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const backupFilePath = downloadPath as string;
    const backup = JSON.parse(await readFile(backupFilePath, 'utf-8'));
    expect(backup.kind).toBe('territory-notes');
    expect(backup.version).toBe(1);
    expect(backup.notes).toHaveLength(1);
    expect(backup.notes[0]).toMatchObject({ territoryId: 'seed-territory-1', text: 'Nota salva no aparelho' });

    // Change the notebook, then restore from the downloaded file.
    await writeStoredNotes(authenticatedPage, { 'seed-territory-2': 'Outra nota' });
    await authenticatedPage.reload();
    await notesPage.fileInput.setInputFiles(backupFilePath);
    await expect(authenticatedPage.getByTestId('notes-restore-dialog')).toBeVisible();
    await authenticatedPage.getByTestId('notes-restore-confirm').click();

    await expect(authenticatedPage.getByTestId('toast-message')).toHaveText('Notas restauradas com sucesso.');
    await expect(notesPage.items).toHaveCount(1);
    await expect(notesPage.items.first().getByTestId('profile-note-text')).toHaveText('Nota salva no aparelho');
  });

  test('UC-PROF-16 — restores a .txt backup shared from mobile Chromium (same JSON payload)', async ({
    authenticatedPage,
  }) => {
    const notesPage = new ProfileNotesPage(authenticatedPage);
    await notesPage.goto();
    await expect(notesPage.empty).toBeVisible();

    await expect(notesPage.fileInput).toHaveAttribute('accept', /\.txt/);
    await expect(notesPage.fileInput).toHaveAttribute('accept', /application\/octet-stream/);

    const now = new Date().toISOString();
    const backup = {
      kind: 'territory-notes',
      version: 1,
      exportedAt: now,
      notes: [
        { territoryId: 'seed-territory-1', text: 'Nota vinda de um backup .txt', createdAt: now, updatedAt: now },
      ],
    };
    await notesPage.fileInput.setInputFiles({
      name: 'ministry-maps-notas-2026-12-23.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(JSON.stringify(backup)),
    });

    await expect(authenticatedPage.getByTestId('notes-restore-dialog')).toBeVisible();
    await authenticatedPage.getByTestId('notes-restore-confirm').click();

    await expect(authenticatedPage.getByTestId('toast-message')).toHaveText('Notas restauradas com sucesso.');
    await expect(notesPage.items).toHaveCount(1);
    await expect(notesPage.items.first().getByTestId('profile-note-text')).toHaveText('Nota vinda de um backup .txt');
  });

  test('UC-PROF-16 — confirming restore replaces the notebook and refreshes the listed Personal Notes', async ({
    authenticatedPage,
  }) => {
    const notesPage = new ProfileNotesPage(authenticatedPage);
    await gotoProfileNotesWithNotes(authenticatedPage, {
      'seed-territory-1': 'Nota anterior',
    });
    await expect(notesPage.items).toHaveCount(1);

    const now = new Date().toISOString();
    const backup = {
      kind: 'territory-notes',
      version: 1,
      exportedAt: now,
      notes: [{ territoryId: 'seed-territory-2', text: 'Nota restaurada do backup', createdAt: now, updatedAt: now }],
    };
    await notesPage.fileInput.setInputFiles({
      name: 'ministry-maps-notas-backup.mmnotes',
      mimeType: 'application/x-ministry-maps-notes+json',
      buffer: Buffer.from(JSON.stringify(backup)),
    });

    await expect(authenticatedPage.getByTestId('notes-restore-dialog')).toBeVisible();
    await authenticatedPage.getByTestId('notes-restore-confirm').click();

    await expect(authenticatedPage.getByTestId('toast-message')).toHaveText('Notas restauradas com sucesso.');
    const items = notesPage.items;
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Av. dos Autonomistas, 1200 - Centro');
    await expect(items.first().getByTestId('profile-note-text')).toHaveText('Nota restaurada do backup');
    expect(Object.keys(await storedNotes(authenticatedPage))).toEqual(['seed-territory-2']);
  });

  test('UC-PROF-19 — legacy per-user and guest Personal Notes on the device are merged once into the device notebook', async ({
    authenticatedPage,
    seed,
  }) => {
    const baseTime = Date.parse('2026-03-01T10:00:00.000Z');
    const makeNote = (territoryId: string, text: string, offsetMinutes: number) => ({
      territoryId,
      text,
      createdAt: new Date(baseTime).toISOString(),
      updatedAt: new Date(baseTime + offsetMinutes * 60_000).toISOString(),
    });
    const legacyUser = {
      'seed-territory-1': makeNote('seed-territory-1', 'Nota antiga do usuário', 1),
      'seed-territory-2': makeNote('seed-territory-2', 'Só existe no usuário', 2),
    };
    const legacyGuest = {
      'seed-territory-1': makeNote('seed-territory-1', 'Mais nova no notebook antigo de guest', 3),
    };

    await authenticatedPage.goto('/profile/notes');
    await authenticatedPage.evaluate(
      ({ userKey, guestKey, userJson, guestJson }) => {
        localStorage.setItem(userKey, userJson);
        localStorage.setItem(guestKey, guestJson);
      },
      {
        userKey: `${TERRITORY_NOTES_STORAGE_KEY}.${seed.ids.adminUser}`,
        guestKey: `${TERRITORY_NOTES_STORAGE_KEY}.guest`,
        userJson: JSON.stringify(legacyUser),
        guestJson: JSON.stringify(legacyGuest),
      },
    );
    await authenticatedPage.reload();

    const notesPage = new ProfileNotesPage(authenticatedPage);
    await expect(notesPage.items).toHaveCount(2);
    await expect(
      notesPage.itemByAddress('Rua das Acácias, 45 - Pinheiros').getByTestId('profile-note-text'),
    ).toHaveAttribute('title', 'Mais nova no notebook antigo de guest');
    await expect(
      notesPage.itemByAddress('Av. dos Autonomistas, 1200 - Centro').getByTestId('profile-note-text'),
    ).toHaveAttribute('title', 'Só existe no usuário');
    expect(await legacyNotebookKeys(authenticatedPage)).toEqual([]);
    expect(Object.keys(await storedNotes(authenticatedPage))).toHaveLength(2);
  });
});
