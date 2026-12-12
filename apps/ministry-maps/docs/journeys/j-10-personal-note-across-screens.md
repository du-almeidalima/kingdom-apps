# J-10 — Personal Note added on `/work` and viewed/edited across all four surfaces for the same territory

- **Priority:** P0 — Personal Notes are device-local in one notebook per device (`ministry-maps.territory-notes`), keyed by territory inside that notebook; the publisher must see and edit the same note from any surface whether signed in or anonymous, without it leaking into shared Territory `Observação` data.
- **Identities:** `ADMIN` (`seed.ids.adminUser`) signed in to Firebase Auth throughout — `/territories` and `/territories/assign` are not reachable by `PUBLISHER` (UC-ASSIGN-22/UC-PROF roles), while `/work/:id` and `/profile/notes` are unguarded and share the exact same device notebook even on a cold `/work` load where `UserStateService` is not yet hydrated.
- **Spec file:** `e2e/tests/journey-personal-note-across-screens.spec.ts`.
- **Composes:** UC-WORK-32, UC-WORK-33, UC-TERR-39, UC-ASSIGN-22, UC-ASSIGN-33, UC-PROF-14, UC-PROF-18.

## Seed

Default baseline only (`resetAndSeed` runs before the test); no extra Firestore seed is needed. Use `test.use({ role: 'admin' })` with the `authenticatedPage` fixture (aliased to `page`). Target the existing territory `seed-territory-1` (`Rua das Acácias, 45 - Pinheiros`, city `São Paulo`, `note` = `Prédio com portaria, falar com o porteiro.`), which is also embedded in the baseline `seed-designation` (`seed.ids.designation`). Browser `localStorage` starts empty for the device notebook (`ministry-maps.territory-notes`). `seed-designation` is expired, which only disables visit controls — the Personal Note row on `/work` cards stays editable.

## Script

All legs run in the `authenticatedPage` browser context (signed in to Firebase Auth as `'admin'`). Personal Notes are written only to `localStorage` under `ministry-maps.territory-notes` and survive `page.goto` navigations. Helper `storedNotes(page)` reads that single key (`e2e/utils/territory-notes.util.ts`); `legacyNotebookKeys(page)` returns any leftover `ministry-maps.territory-notes.<suffix>` keys.

### Leg 1 — Add on `/work/:id` (UC-WORK-32, UC-WORK-33)

1. Cold-load `/work/seed-designation` (`workPage.goto(seed.ids.designation)`). On `/login` before this navigation only Firebase Auth is set (`UserStateService` still empty).
2. Card `Rua das Acácias, 45 - Pinheiros` shows `Adicione uma nota pessoal sobre este território.` in `work-item-note-text` without expanding or opening a dialog.
3. Click `work-item-note-edit` → `work-item-note-input` is focused; fill two lines separated by `\n` (`firstNote`), wait for autosave, click `Concluir edição` (`work-item-note-edit`).

⟶ **HAND-OFF (device notebook, `expect.poll`):**
`localStorage['ministry-maps.territory-notes'][seed-territory-1].text` equals `firstNote`; `work-item-note-text` `title` equals `firstNote`; `legacyNotebookKeys(page)` is `[]` (no `.guest` or `.<uid>` keys). Firestore `seed-territory-1` still has `note === 'Prédio com portaria, falar com o porteiro.'` and no `personalNote` field.

### Leg 2 — View and edit on `/territories` (UC-TERR-39)

1. Open `/territories`, select city `São Paulo` and expand `Rua das Acácias, 45 - Pinheiros` (`territory-expand`).
2. `territory-note-text` already has `title === firstNote` — proving the note added on `/work` landed in the shared device notebook.
3. Click `territory-note-edit` (`territory-note-input` value equals `firstNote`), fill `secondNote`, wait for autosave, click `Concluir edição`.

⟶ **HAND-OFF (device notebook, `expect.poll`):**
`storedNotes(page)['seed-territory-1'].text` becomes `secondNote` and `territory-note-text` `title` equals `secondNote`.

### Leg 3 — View and edit on `/territories/assign` (UC-ASSIGN-22, UC-ASSIGN-33)

1. Open `/territories/assign` (`assignPage.goto()`), select `São Paulo` and expand the same territory (`assign-territory-expand`).
2. `assign-territory-note-text` already has `title === secondNote`.
3. Click `assign-territory-note-edit` (`assign-territory-note-input` value equals `secondNote`), fill `thirdNote`, wait for autosave, click `Concluir edição`.

⟶ **HAND-OFF (device notebook, `expect.poll`):**
`storedNotes(page)['seed-territory-1'].text` becomes `thirdNote` and `assign-territory-note-text` `title` equals `thirdNote`.

### Leg 4 — View and edit on `/profile/notes` (UC-PROF-14, UC-PROF-18)

1. Open `/profile/notes` (`ProfileNotesPage.goto()`): heading `Minhas notas` (`profile-notes-heading`), exactly one `profile-note-item` card listed (`profileNotesPage.itemByAddress(ADDRESS)`), showing city `São Paulo` and no `[aria-expanded]` controls.
2. `profile-note-text` `title` equals `thirdNote`.
3. Click `profile-note-edit` (`profile-note-input` value equals `thirdNote`), fill `fourthNote`, wait for autosave, click `Concluir edição`.

⟶ **HAND-OFF (device notebook, `expect.poll`):**
`storedNotes(page)['seed-territory-1'].text` becomes `fourthNote` and `profile-note-text` `title` equals `fourthNote`.

### Leg 5 — Read back on `/work` and `/territories`

1. Cold-load `/work/seed-designation` (`workPage.goto`) → `work-item-note-text` `title` equals `fourthNote`.
2. Open `/territories` (`São Paulo`), expand `Rua das Acácias, 45 - Pinheiros` → `territory-note-text` `title` equals `fourthNote`.

⟶ **HAND-OFF (notebook & Firestore unchanged):**
`legacyNotebookKeys(page)` is still `[]`. `db.getDoc(db.collections.territories, 'seed-territory-1')['note']` still equals `'Prédio com portaria, falar com o porteiro.'` and `db.getCollectionDocs(db.collections.designations)` still has only the 1 baseline designation.
