import { expect, test } from '../fixtures';
import { AssignTerritoriesPage } from '../page-objects/assign-territories.page';
import { ProfileNotesPage } from '../page-objects/profile-notes.page';
import { TerritoriesPage } from '../page-objects/territories.page';
import { WorkPage } from '../page-objects/work.page';
import { legacyNotebookKeys, storedNotes } from '../utils/territory-notes.util';

const TERRITORY_ID = 'seed-territory-1';
const ADDRESS = 'Rua das Acácias, 45 - Pinheiros';
const OBSERVACAO = 'Prédio com portaria, falar com o porteiro.';
const PLACEHOLDER = 'Adicione uma nota pessoal sobre este território.';

test.use({ role: 'admin' });

/**
 * J-10 — One Personal Note for the same territory is added on `/work` and viewed/edited on `/territories`,
 * `/territories/assign` and `/profile/notes`: all four surfaces read and write the single device notebook.
 *
 * Composes UC-WORK-32/33 + UC-TERR-39 + UC-ASSIGN-22/33 + UC-PROF-14/18.
 */
test('J-10 — Personal Note: add on /work → view/edit on /territories, /territories/assign and /profile/notes → read back', async ({
  authenticatedPage: page,
  db,
  seed,
}) => {
  const territoriesPage = new TerritoriesPage(page);
  const assignPage = new AssignTerritoriesPage(page);
  const workPage = new WorkPage(page);
  const profileNotesPage = new ProfileNotesPage(page);

  // ── Leg 1 — Add a Personal Note on /work/:id (cold load; UserStateService not yet hydrated) ──
  await workPage.goto(seed.ids.designation);

  const workRow = workPage.itemByAddress(ADDRESS);
  const workNoteText = workRow.getByTestId('work-item-note-text');
  await expect(workNoteText).toContainText(PLACEHOLDER);

  await workRow.getByTestId('work-item-note-edit').click();
  const firstInput = workRow.getByTestId('work-item-note-input');
  await expect(firstInput).toBeFocused();

  const firstNote = 'Portão verde\nConversar com a Jane na próxima visita.';
  await firstInput.fill(firstNote);
  await expect.poll(async () => (await storedNotes(page))[TERRITORY_ID]?.text).toBe(firstNote);

  await workRow.getByTestId('work-item-note-edit').click();
  await expect(workNoteText).toHaveAttribute('title', firstNote);
  expect(await legacyNotebookKeys(page)).toEqual([]);

  // ⟶ HAND-OFF: Personal Note is on this device only, never in Firestore.
  const territoryDocAfterAdd = await db.getDoc(db.collections.territories, TERRITORY_ID);
  expect(territoryDocAfterAdd?.['note']).toBe(OBSERVACAO);
  expect(territoryDocAfterAdd?.['personalNote']).toBeUndefined();

  // ── Leg 2 — View and edit the note added on /work on /territories (UC-TERR-39) ──
  await territoriesPage.goto();
  await territoriesPage.selectCity('São Paulo');

  const territoriesRow = territoriesPage.territoryByAddress(ADDRESS);
  await territoriesRow.getByTestId('territory-expand').click();
  const territoryNoteText = territoriesRow.getByTestId('territory-note-text');
  await expect(territoryNoteText).toHaveAttribute('title', firstNote);

  await territoriesRow.getByTestId('territory-note-edit').click();
  const secondInput = territoriesRow.getByTestId('territory-note-input');
  await expect(secondInput).toHaveValue(firstNote);

  const secondNote = 'Portão azul, tocar a campainha duas vezes\nFalar com a dona Maria.';
  await secondInput.fill(secondNote);
  await expect.poll(async () => (await storedNotes(page))[TERRITORY_ID]?.text).toBe(secondNote);

  await territoriesRow.getByTestId('territory-note-edit').click();
  await expect(territoryNoteText).toHaveAttribute('title', secondNote);

  // ── Leg 3 — View and edit on /territories/assign (UC-ASSIGN-22/33) ──
  await assignPage.goto();
  await assignPage.selectCity('São Paulo');

  const assignRow = assignPage.checkboxByAddress(ADDRESS);
  await assignRow.getByTestId('assign-territory-expand').click();
  const assignNoteText = assignRow.getByTestId('assign-territory-note-text');
  await expect(assignNoteText).toHaveAttribute('title', secondNote);

  await assignRow.getByTestId('assign-territory-note-edit').click();
  const thirdInput = assignRow.getByTestId('assign-territory-note-input');
  await expect(thirdInput).toHaveValue(secondNote);

  const thirdNote = 'Texto final em Assign\nLinha adicionada na página de designar.';
  await thirdInput.fill(thirdNote);
  await expect.poll(async () => (await storedNotes(page))[TERRITORY_ID]?.text).toBe(thirdNote);

  await assignRow.getByTestId('assign-territory-note-edit').click();
  await expect(assignNoteText).toHaveAttribute('title', thirdNote);

  // ── Leg 4 — /profile/notes lists and edits the same note directly (UC-PROF-14/18) ──
  await profileNotesPage.goto();
  await expect(profileNotesPage.heading).toHaveText('Minhas notas');

  await expect(profileNotesPage.items).toHaveCount(1);
  await expect(profileNotesPage.items.locator('[aria-expanded]')).toHaveCount(0);

  const card = profileNotesPage.itemByAddress(ADDRESS);
  const profileNoteText = card.getByTestId('profile-note-text');
  await expect(card).toContainText('São Paulo');
  await expect(profileNoteText).toHaveAttribute('title', thirdNote);

  await card.getByTestId('profile-note-edit').click();
  const profileInput = card.getByTestId('profile-note-input');
  await expect(profileInput).toHaveValue(thirdNote);

  const fourthNote = 'Texto final em Minhas notas\nLinha adicionada na página de notas';
  await profileInput.fill(fourthNote);
  await expect.poll(async () => (await storedNotes(page))[TERRITORY_ID]?.text).toBe(fourthNote);

  await card.getByTestId('profile-note-edit').click();
  await expect(profileNoteText).toHaveAttribute('title', fourthNote);

  // ── Leg 5 — Read back on /work and /territories ──
  await workPage.goto(seed.ids.designation);
  await expect(workPage.itemByAddress(ADDRESS).getByTestId('work-item-note-text')).toHaveAttribute('title', fourthNote);

  await territoriesPage.goto();
  await territoriesPage.selectCity('São Paulo');
  const territoriesRowAgain = territoriesPage.territoryByAddress(ADDRESS);
  await territoriesRowAgain.getByTestId('territory-expand').click();
  await expect(territoriesRowAgain.getByTestId('territory-note-text')).toHaveAttribute('title', fourthNote);

  expect(await legacyNotebookKeys(page)).toEqual([]);
  expect((await db.getDoc(db.collections.territories, TERRITORY_ID))?.['note']).toBe(OBSERVACAO);
  expect(await db.getCollectionDocs(db.collections.designations)).toHaveLength(1);
});
