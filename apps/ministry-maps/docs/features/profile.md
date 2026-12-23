# Profile (`UC-PROF`)

This document describes the behavioural use cases for the `/profile` screen: the signed-in user's
identity card, the congregation-switch affordance (`APP_ADMIN`/`SUPERINTENDENT` only), and logout.

**Route:** `/profile`
**Actors:** every signed-in role (`PUBLISHER`, `ORGANIZER`, `ELDER`, `ADMIN`, `SUPERINTENDENT`,
`APP_ADMIN`) reaches the full page. **Anonymous** visitors get the guest variant, which only links to
`/profile/notes`.
Only `APP_ADMIN`/`SUPERINTENDENT` see the congregation-switch card. Field/model shapes referenced below
are in [`../domain/data-model.md`](../domain/data-model.md); pt-BR ↔ English vocabulary is in
[`../domain/glossary.md`](../domain/glossary.md).

### Identity card

#### UC-PROF-01 — Identity card renders the signed-in ADMIN's name, role badge and congregation

- **Actor:** Admin
- **Route:** `/profile`
- **Preconditions (seed):** default baseline (`seed.ids.adminUser` = `Carlos Almeida`, role `ADMIN`, congregation `seed.ids.congregation` = `Congregação Jardim Primavera`)
- **Steps:** 1. `signInAs('admin')` → 2. open `/profile`
- **Expected UI:** the `figcaption` inside `.user-initials-figure` reads `CA` (`getUserInitials('Carlos Almeida')` → first letter of the first two space-separated tokens); the `<h2 class="t-headline4">` reads exactly `Carlos Almeida`; `.user-card__privilege-badge` reads exactly `Admin` (`getTranslatedRole(RoleEnum.ADMIN)`); the subtitle `<span class="t-body2">` reads exactly `Congregação Jardim Primavera`
- **Expected persistence:** `db.getDoc(db.collections.users, seed.ids.adminUser).name === 'Carlos Almeida'` and `.role === 'ADMIN'`; `db.getDocSnapshot(db.collections.users, seed.ids.adminUser).data().congregation` is a Firestore `DocumentReference` whose path resolves to `db.collections.congregations/seed.ids.congregation`; `db.getDoc(db.collections.congregations, seed.ids.congregation).name === 'Congregação Jardim Primavera'`
- **Edge cases:** none of `fullName`/`congregation`/`role`/the initials figure carry a `data-testid` — select by class or text; a hypothetical single-word name falls through to `splitWords[0].substring(0,2)` instead of the two-initial rule (untested by this seed)
- **Priority:** P0 · **Gaps:** no `data-testid` on the identity card or any of its fields

#### UC-PROF-02 — Identity card renders for a PUBLISHER (badge `Publicador`)

- **Actor:** Publisher
- **Route:** `/profile`
- **Preconditions (seed):** default baseline (`seed.ids.publisherUsers[0]` = `Ana Souza`, role `PUBLISHER`)
- **Steps:** 1. `signInAs('publisher')` → 2. open `/profile`
- **Expected UI:** initials `AS`; name `Ana Souza`; badge exactly `Publicador` (`getTranslatedRole` default case); congregation subtitle still `Congregação Jardim Primavera` (same seeded congregation as the admin)
- **Expected persistence:** `db.getDoc(db.collections.users, seed.ids.publisherUsers[0]).role === 'PUBLISHER'`
- **Edge cases:** the congregation-switch card (see `UC-PROF-04`) is absent for this role — `*libAuthorize` clears the `<kingdom-apps-change-congregation>` block since `PUBLISHER` is not in `[APP_ADMIN, SUPERINTENDENT]`
- **Priority:** P1 · **Gaps:** none

#### UC-PROF-03 — Anonymous visit renders the guest profile page

- **Actor:** Anonymous
- **Route:** `/profile`
- **Preconditions (seed):** none required; do not sign in
- **Steps:** 1. `page.goto('/profile')` without calling `signInAs`
- **Expected UI:** the page renders at `/profile` with a single section: the `Minhas notas` link (`profile-notes-link`) → `/profile/notes`. No identity card, notifications link, appearance settings, install settings or logout button
- **Expected persistence:** N/A; assert `db.getCollectionDocs(db.collections.users)` is unchanged (still the 8 baseline users)
- **Edge cases:** a signed-in publisher always gets the full page, even after a hard reload; `/profile/notifications` requires signing in
- **Priority:** P1 · **Gaps:** none

### Congregation switch (`APP_ADMIN` / `SUPERINTENDENT` only)

#### UC-PROF-04 — Switch card is hidden for `ADMIN` and `PUBLISHER`

- **Actor:** Admin, Publisher
- **Route:** `/profile`
- **Preconditions (seed):** default baseline
- **Steps:** 1. `signInAs('admin')` → open `/profile` → observe → 2. `signInAs('publisher')` → open `/profile` → observe
- **Expected UI:** in both cases the "Administrador" section (`kingdom-apps-change-congregation`, title `Administrador`, intro `Selecione a congregação que deseja ver:`) never renders — `ProfileBO.CHANGE_CONGREGATION_ALLOWED = [APP_ADMIN, SUPERINTENDENT]` excludes both `ADMIN` and `PUBLISHER`, and `*libAuthorize` clears the block for any non-matching role
- **Expected persistence:** `db.getDoc(db.collections.users, seed.ids.adminUser).role === 'ADMIN'`; `db.getDoc(db.collections.users, seed.ids.publisherUsers[0]).role === 'PUBLISHER'` — neither is in the allow-list
- **Edge cases:** this differs from [`../domain/roles-and-permissions.md §4`](../domain/roles-and-permissions.md#4-in-template-authorization---libauthorize) table only in emphasis — `ADMIN` (the congregation's own admin) explicitly cannot switch congregations, only `SUPERINTENDENT`/`APP_ADMIN` (circuit-level roles) can
- **Priority:** P1 · **Gaps:** none

#### UC-PROF-05 — Switch card lists every congregation, ordered by name

- **Actor:** Superintendent or App Admin (harness extension needed — only `'admin'`/`'publisher'` exist in `signInAs` today)
- **Route:** `/profile`
- **Preconditions (seed):** default baseline plus a second congregation `buildCongregation({ id: 'seed-congregation-2', name: 'Congregação Vila Nova' })`; a user with role `SUPERINTENDENT` or `APP_ADMIN`
- **Steps:** 1. sign in as that user → 2. open `/profile` → 3. open the `<select>` inside "Administrador"
- **Expected UI:** the `<option>`s are the full congregation list ordered alphabetically by `name` (`getCongregations()` runs `orderBy('name','asc')`) — `Congregação Jardim Primavera` before `Congregação Vila Nova`; the initially selected option matches `user().congregation.id`; before this fetch resolves, the `<select>` shows exactly one bootstrap option built client-side from the current user's own congregation (`congregations` signal's initial value)
- **Expected persistence:** `db.getCollectionDocs(db.collections.congregations)` returns both seeded congregations; assert their `name`s match the option order above
- **Edge cases:** `getCongregations()` is a one-shot `getDocs`, not a live listener — a congregation created by another actor after this page has loaded will not appear without a reload
- **Priority:** P1 · **Gaps:** `signInAs('superintendent'|'app_admin')` harness extension needed; no `data-testid` on the `<select>` (use `lib-select`/`name="Cidade"` — note the attribute is literally `name="Cidade"`, a copy/paste artifact, not `"Congregação"`)

#### UC-PROF-06 — Switching congregation persists the reference, updates state, and needs a fresh navigation (not a hard reload) to affect `/territories`

- **Actor:** Superintendent or App Admin (harness extension needed)
- **Route:** `/profile`
- **Preconditions (seed):** default baseline plus `seed-congregation-2` (`Congregação Vila Nova`, cities `['Campinas']`); a `SUPERINTENDENT`/`APP_ADMIN` user on `seed-congregation`
- **Steps:** 1. open `/profile` → 2. select `Congregação Vila Nova` in the switch `<select>` → 3. navigate to `/territories`
- **Expected UI:** the switch section shows its `isLoading` spinner (`kingdom-apps-section [isLoading]`) while the write is in flight; afterwards `/territories`'s city filter offers `Campinas` (from the new congregation), because `TerritoriesPageComponent.ngOnInit` re-reads `UserStateService.currentUser` **fresh on every navigation that recreates the component** — `ProfileBO.changeUserCongregation` calls `UserStateService.setUser(updatedUser)` synchronously in its success `tap`, so the in-memory state is already correct by the time `/territories` mounts; a full browser reload is **not** required for this specific flow (contrast with `UC-CFG-11`, where no `setUser` call exists at all)
- **Expected persistence:** `db.getDocSnapshot(db.collections.users, <uid>).data().congregation` is now a `DocumentReference` to `congregations/seed-congregation-2`; `db.getDoc(db.collections.congregations, 'seed-congregation-2').cities` still `['Campinas']` (unchanged by the switch)
- **Edge cases:** if `/territories` was already mounted **before** the switch (e.g. two open tabs, or a SPA route that does not destroy the component), it will not react — `ngOnInit` runs once, it does not read `UserStateService.user` reactively (see [`../domain/data-model.md §4.6`](../domain/data-model.md#46-realtime-vs-one-shot-reads))
- **Priority:** P1 · **Gaps:** `signInAs('superintendent'|'app_admin')` harness extension needed

#### UC-PROF-07 — ⚠ `ProfileBO.changeUserCongregation` silently no-ops for a user without a congregation

- **Actor:** Superintendent or App Admin (harness extension needed)
- **Route:** `/profile`
- **Preconditions (seed):** a `SUPERINTENDENT`/`APP_ADMIN` user document with `congregation` unset (no `DocumentReference` field at all)
- **Steps:** 1. programmatically invoke the switch flow with that user's id (or, once the harness supports it, sign in and use the `<select>` — note that `resolveUser`'s `EMPTY_CONGREGATION` fallback means such a user would actually see an empty-string `congregation.id`, not a missing field, so this path is only reachable if the Firestore doc itself omits `congregation`) → 2. attempt to switch
- **Expected UI:** `changeUserCongregation` returns `of(null)` — no error, no toast, nothing visibly happens; `isLoading` still flips back to `false` via `finalize`
- **Expected persistence:** `db.getDoc(db.collections.users, uid)` is byte-for-byte unchanged — no write occurs, since the `switchMap` short-circuits before calling `userRepository.update`
- **Edge cases:** this guard is defensive dead code in the current UI, because `resolveUser()` always substitutes `EMPTY_CONGREGATION` for a missing reference before the user ever reaches `UserStateService` — a "no congregation" user's `.congregation` object is always truthy (just empty), so the `!user.congregation` branch inside `ProfileBO` can only be hit by a raw Firestore document lacking the field entirely
- **Priority:** P2 · **Gaps:** `⚠ suspected defect`-adjacent (dead/unreachable guard from the UI); `signInAs('superintendent'|'app_admin')` harness extension needed to exercise even the reachable half

#### UC-PROF-08 — ⚠ `ProfileBO.changeUserCongregation` throws for a non-privileged role, and the UI swallows the error silently

- **Actor:** Any role outside `[APP_ADMIN, SUPERINTENDENT]`
- **Route:** `/profile`
- **Preconditions (seed):** default baseline; the target user's Firestore `role` is mutated (via `db.firestore`) to `PUBLISHER` **after** the switch card has already rendered (so the template-level `*libAuthorize` gate, evaluated once in `ngOnInit`, does not re-hide the card)
- **Steps:** 1. sign in as a `SUPERINTENDENT`/`APP_ADMIN` seed user → open `/profile` (card renders) → 2. via `db.firestore`, set that user's `role` to `PUBLISHER` → 3. select a different congregation in the `<select>`
- **Expected UI:** `ProfileBO.changeUserCongregation` throws `Error('Changing congregations is not authorized by Non-Admin users.')` inside the `switchMap`; `ChangeCongregationComponent.handleChangeCongregation` calls `.subscribe()` with **no error callback**, so the error is unhandled (surfaces only as a browser console error) — `isLoading` still resets to `false` via `finalize` (which runs on both `next` and `error`); no toast, no inline message appears anywhere; because `user()`'s signal was never updated, the next change-detection cycle resets the native `<select>`'s displayed value back to the original congregation (`[ngModel]` is one-way bound from the signal)
- **Expected persistence:** `db.getDoc(db.collections.users, uid).congregation` (the reference) is unchanged — `getById` runs first and the throw happens before any `userRepository.update` call
- **Edge cases:** in practice this branch is unreachable through the UI without exactly this kind of mid-session role downgrade, because the template gate and the BO's own role check use the same allow-list — a test locking in this behaviour is documenting a defence-in-depth path, not a common user journey
- **Priority:** P2 · **Gaps:** `⚠ suspected defect` — the thrown error is never surfaced to the user; test must assert the `<select>` visually reverts and no toast appears, not that an error message is shown; `signInAs('superintendent'|'app_admin')` harness extension needed

### Logout

#### UC-PROF-09 — Logout confirmation dialog, confirm → `/login` and cleared state

- **Actor:** Admin (or Publisher — identical flow)
- **Route:** `/profile`
- **Preconditions (seed):** default baseline
- **Steps:** 1. `signInAs('admin')` → open `/profile` → 2. click the `SAIR` button (icon `log-out-7` + label text `SAIR`) → 3. observe the confirmation dialog → 4. click `Confirmar`
- **Expected UI:** dialog title exactly `Sair`; body text exactly `Você realmente deseja sair?`; footer buttons `Cancelar` / `Confirmar` (shared `ConfirmDialogComponent`, see [`../domain/glossary.md §2`](../domain/glossary.md#2-cross-app-ui-labels)); after `Confirmar`, the page navigates to `/login`
- **Expected persistence:** N/A for the logout action itself (it only calls Firebase Auth `signOut`, no Firestore write); assert `db.auth` no longer has an active session for that uid, and that `db.getCollectionDocs(db.collections.users)` is unchanged (logout never deletes/modifies the user document)
- **Edge cases:** `AuthService.logOut()` calls `authRepository.logOut()` without subscribing to the returned observable — the underlying `signOut(auth)` promise is still created (and thus executes) eagerly at call time, so the sign-out itself is not silently skipped (same "fire-and-forget but still fires" pattern as [`../domain/data-model.md §4.2.1`](../domain/data-model.md#421-the-visit-write-back-is-fire-and-forget)); the actual navigation to `/login` is driven separately, by `AuthService`'s `authStateChanged` subscription noticing the user disappeared
- **Priority:** P0 · **Gaps:** no `data-testid` on the `SAIR` button or the dialog; select by role/text (`getByRole('button', { name: 'Sair' })`-style queries work since the icon has no separate accessible text)

#### UC-PROF-10 — Logout cancel keeps the user on `/profile`

- **Actor:** Admin
- **Route:** `/profile`
- **Preconditions (seed):** default baseline
- **Steps:** 1. `signInAs('admin')` → open `/profile` → 2. click `SAIR` → 3. click `Cancelar`
- **Expected UI:** dialog closes; the URL stays `/profile`; the identity card still shows `Carlos Almeida` / `Admin` / `Congregação Jardim Primavera`
- **Expected persistence:** `db.auth` session for `seed.ids.adminUser` remains active; `db.getDoc(db.collections.users, seed.ids.adminUser)` unchanged
- **Edge cases:** `ConfirmDialogComponent.handleCancel(false)` closes with a falsy result, which the page's `.closed.subscribe(res => { if (res) { … } })` guard ignores entirely — clicking the dialog's own close affordance (if any) behaves identically to `Cancelar` since both resolve the same `closed` observable with a falsy value
- **Priority:** P1 · **Gaps:** none

### Appearance settings

#### UC-PROF-11 — Appearance settings renders theme options with current preference selected

- **Actor:** Any user on `/profile`
- **Route:** `/profile`
- **Preconditions:** theme preference stored in `localStorage` or defaulting to `system`
- **Expected UI:** `data-testid="appearance-settings"` renders card with title `Aparência` and 3 options: `Padrão do sistema` (`system`), `Claro` (`light`), `Escuro` (`dark`). The active preference is visually marked as selected.
- **Priority:** P0

#### UC-PROF-12 — Changing theme preference updates application theme immediately and persists

- **Actor:** Any user on `/profile`
- **Route:** `/profile`
- **Steps:** Click on `Claro`, `Escuro`, or `Padrão do sistema`.
- **Expected UI & State:** `html[data-theme]` updates to the chosen preference (`light`|`dark`|`system`), `html[data-resolved-theme]` reflects effective color scheme (`light`|`dark`), meta theme-color updates (`#E7E6E4` for light, `#121212` for dark).
- **Expected persistence:** `localStorage.getItem('ministry-maps.theme-preference')` holds the selected literal (`system`|`light`|`dark`). No Firestore mutation occurs.
- **Priority:** P0

#### UC-PROF-13 — Appearance setting syncs across open browser tabs

- **Actor:** Any user with multiple tabs open
- **Steps:** Change theme in Tab A.
- **Expected UI & State:** Tab B reacts to the `StorageEvent` and updates `html[data-theme]`, `html[data-resolved-theme]`, and meta theme-color without reload.
- **Priority:** P1

### Personal notes

Personal Notes are kept only on the device and never sent to the server: **one notebook per device**, keyed
by territory under `localStorage['ministry-maps.territory-notes']`, shared whether signed in or anonymous (people
sharing a device share its notebook). Legacy per-user/guest keys (`ministry-maps.territory-notes.<uid>` and
`.guest`) are merged once into it on first read (newest `updatedAt` per territory wins) and removed.
`TerritoryNotesBO` reads it once when first injected (independent of `UserStateService` and sign-in state);
territory rows on `/territories` and `/territories/assign` defer that injection until the first row expand
(`@defer (when expanded())` on `TerritoryPersonalNoteComponent`), whereas `/profile/notes` instantiates
`TerritoryNotesBO` and `TerritoryPersonalNoteComponent` immediately so every note is visible without expanding.

#### UC-PROF-14 — `/profile/notes` lists the notebook with territory data and the inline Personal Note row, cache first

- **Actor:** any publisher, signed in or not
- **Route:** `/profile/notes`
- **Preconditions:** at least one Personal Note saved for a territory that exists (write one through the visit dialog or expanded row details)
- **Steps:** 1. open `/profile/notes`
- **Expected UI:** header row with heading `Minhas notas` on the left and two rounded icon buttons (`lib-icon-button`, `title` and `aria-label` `Fazer backup` and `Restaurar backup`) on its right: `profile-notes-backup` with `download-20` (save icon replacing the old download glyph in the sprite) and `profile-notes-restore` with `cloud-upload-thin`, plus the hidden `profile-notes-file-input` (`accept=".mmnotes,.txt,text/plain,application/octet-stream"` — `application/octet-stream` maps to `public.data` on iOS, which otherwise drops unrecognized extensions like `.mmnotes`); one `profile-note-item` card per note in the notebook (most recently updated first). Each card shows the territory icon (`lib-icon`), the address (`note-item__title`, bold), the city below it (`note-item__city`, muted) and — when the territory has a `mapsLink` — the `profile-note-maps` button (`Abrir no Google Maps`) at the top right. On the second card row (`grid-column: 1 / -1`, `display: grid; grid-template-columns: subgrid`), without any expand/collapse section or chevron, is the shared Personal Note component (`TerritoryPersonalNoteComponent`, `testIdPrefix="profile"` → host `profile-note`, text `profile-note-text`, pencil `profile-note-edit` titled `Editar nota`/`Concluir edição`, editor `profile-note-input`) — its three cells occupy the card's `icon | content | actions` tracks via subgrid, so `note-2` sits under the territory icon, note text aligns under the address and the pencil sits under Maps; `.note-item__personal-note` draws a 1px `var(--kui-color-border)` divider above it (same color as the divider above `Histórico de visitas` in row details) with a `0.5rem` margin above the bar (on top of the card's `0.5rem` row-gap, 10px between city and divider) and `0.75rem` padding below the bar before the note text — territory row details on `/territories` and `/territories/assign` do not draw this top divider: it shows the `note-2` icon and the note text keeping line breaks (`white-space: pre-line`), clamped to 4 lines with ellipsis (`-webkit-line-clamp: 4` on `-webkit-box`) with the full text in `title`. While territories load the card reads `Carregando território…`; a note whose territory no longer exists reads `Território não encontrado` with no icon/Maps button (its Personal Note row still renders and stays editable). An empty notebook shows `Você ainda não salvou nenhuma nota.` (`profile-notes-empty`)
- **Expected persistence:** none — the page sends nothing to the server. Territory data is read cache first and merged with the server read (`TerritoryNotesBO.loadNoteTerritories`), so cached-only territories keep their data and the list opens offline
- **Edge cases:** placeholder text has no `title` tooltip (visible after clearing a note in place — see UC-PROF-18)
- **Priority:** P0

#### UC-PROF-15 — Backup downloads `.mmnotes` on desktop and opens the native share sheet on mobile

- **Actor:** any publisher
- **Route:** `/profile/notes`
- **Steps:** 1. click the `Fazer backup` icon button (`profile-notes-backup`, `title`/`aria-label` `Fazer backup`) on the heading row
  Both `ProfileNotesPageComponent` and `TerritoryCsvExporterBO` delegate file saving to the shared, domain-free helpers in `apps/ministry-maps/src/app/shared/utils/save-file.ts`: `downloadFile(blob, fileName)` (object-URL `<a download>` appended to `document.body`, clicked and removed with `revokeObjectURL` in `finally`) and `shareOrDownloadFile(blob, { fileName, type?, shareAlternatives?, strategy? })` → `'shared' | 'cancelled' | 'downloaded'`.

- **Expected UI (desktop, `isMobileDevice()` false, `strategy` `'auto'` default):** `shareOrDownloadFile` downloads `ministry-maps-notas-<YYYY-MM-DD>.mmnotes` via `downloadFile` directly (Web Share is never called)
- **Expected UI (mobile, `isMobileDevice()` true, Web Share file sharing available):** opens the OS native share sheet (Save to Files, Google Drive, WhatsApp, Mail, AirDrop…) via `navigator.share({ files: [file] })` after checking `navigator.canShare({ files: [file] })` — only `files` is passed (no `title`/`text`, because WebKit's `WKShareSheet` adds a non-empty `title` as an extra plain-text item beside the file). Candidates are built lazily as `File`s from the same `blob` and tried in order:
  - Primary candidate is the `.mmnotes` file (`fileName`, `type` defaulting to `application/x-ministry-maps-notes+json`): accepted by iOS/iPadOS Safari (WebKit's `canShare` does not restrict extensions, and `WKShareSheet` falls back to `UTTypeData`/`public.data` while keeping the `.mmnotes` filename).
  - Chromium (Android Chrome, Edge, Samsung Internet) restricts Web Share files to a fixed extension+MIME allowlist that excludes both `.mmnotes` and `.json`/`application/json`, but allows `.txt` + `text/plain`. So when `canShare` rejects the `.mmnotes` file, `shareAlternatives` tries `{ fileName: <same base>.txt, type: 'text/plain' }`, sharing the **exact same JSON bytes** as `ministry-maps-notas-<YYYY-MM-DD>.txt`.
- **Fallbacks (downloads `ministry-maps-notas-<YYYY-MM-DD>.mmnotes` normally):** whenever sharing cannot complete for any reason other than the user explicitly dismissing the sheet — `navigator.canShare`/`navigator.share` missing, `canShare` throwing or returning `false` for every candidate, or `share()` rejecting with `NotAllowedError`/`TypeError`/`DataError` or even a non-cancellation `AbortError` such as Chromium's `"Share failed"` (`INTERNAL_ERROR`). Only a cancellation `AbortError` (`message` matching `/cancel/i`, i.e. Chromium `"Share canceled"` / WebKit `"Abort due to cancellation of share."`) resolves `'cancelled'` without downloading. Restoring works for both formats because `parseBackup` validates content (`kind`, `version`, note fields), never the filename extension (see UC-PROF-16).
- **Expected persistence:** the file is JSON with `kind: 'territory-notes'`, `version: 1`, `exportedAt` and `notes[]` — each note carrying `territoryId`, `text`, `createdAt` and `updatedAt`
- **Priority:** P1 · **Coverage:** `save-file.spec.ts` (all `downloadFile`/`shareOrDownloadFile` branches: desktop vs mobile, `strategy: 'share'`, type override, alternatives order, cancellation vs non-cancellation `AbortError` and other errors, missing APIs), `profile-notes-page.component.spec.ts` (delegation of blob + alternatives to `shareOrDownloadFile`) and `profile.spec.ts` (desktop download/restore round-trip and `.txt` restore); native OS share sheets themselves require manual device verification

#### UC-PROF-16 — Restore validates on selection, previews both sides, replaces on confirm

- **Actor:** any publisher
- **Route:** `/profile/notes`
- **Steps:** 1. click the `Restaurar backup` icon button (`profile-notes-restore`, `title`/`aria-label` `Restaurar backup`) on the heading row → 2. pick a `.mmnotes` file or a `.txt` backup shared from mobile → 3. read the dialog → 4. click `Substituir notas`
- **Expected UI:** a file that is not a valid notes backup shows the toast `Arquivo de backup inválido.` and opens no dialog. A valid file opens the `Restaurar notas` dialog with two lines: `Neste aparelho` and `No arquivo`, each with the number of notes and the date of the last change (`Nenhuma nota` when there are none). `Cancelar` keeps the notebook untouched
- **Expected persistence:** only after `Substituir notas` does the device notebook become the file's notes, overwriting the previous ones; the list immediately refreshes to the restored notes (fetching Territory data for any territory ids not already loaded on the page, cache first) and the toast `Notas restauradas com sucesso.` appears
- **Priority:** P0 · **Coverage:** `profile.spec.ts` (including `.txt` shared-backup restore)

#### UC-PROF-18 — Personal Notes are edited and cleared inline on `/profile/notes` and stay on the device

- **Actor:** any publisher, signed in or not
- **Route:** `/profile/notes`
- **Preconditions:** at least two Personal Notes saved in the device notebook
- **Steps:** 1. open `/profile/notes` → 2. click `profile-note-edit` on one card → 3. edit `profile-note-input` (multi-line) and pause → 4. click `Concluir edição` → 5. edit it again, clear the textarea to empty and pause → 6. click `Concluir edição` → 7. reload the page
- **Expected UI:** clicking `profile-note-edit` turns the note text into the autofocused textarea `profile-note-input` (`aria-label="Minhas notas"`) holding the note's text. Text is autosaved 1s after the last keystroke; while editing, the card keeps its position in the list (editing does not reorder cards mid-session) and the editor stays open even after the note is emptied. Leaving edit mode shows the saved multi-line text (4-line clamp + `title`), or the placeholder `Adicione uma nota pessoal sobre este território.` (no `title`) once the note is empty. Reloading lists only notes still in the notebook (an empty notebook shows `profile-notes-empty`)
- **Expected persistence:** only localStorage under the single device notebook (`ministry-maps.territory-notes`): non-empty text upserts the `TerritoryNote` (preserving `createdAt`, refreshing `updatedAt`); whitespace-only text deletes it. Firestore is never written (`Territory.note` and designations unchanged)
- **Edge cases:** clicking Maps (`profile-note-maps`) opens Google Maps via `openGoogleMapsHandler` without toggling note editing
- **Priority:** P0

#### UC-PROF-19 — Legacy per-user and guest Personal Notes on the device merge once into the device notebook

- **Actor:** Anyone using a device that already holds Personal Notes under the previous per-user / guest localStorage keys
- **Route:** `/profile/notes` (migration runs on the first `TerritoryNotesBO` read on any page)
- **Preconditions:** `localStorage` holds `ministry-maps.territory-notes.<adminUid>` and `ministry-maps.territory-notes.guest` with two non-overlapping territories and one shared territory whose note text/`updatedAt` differs between the two keys
- **Steps:** 1. seed both legacy keys → 2. reload `/profile/notes` → 3. inspect the cards and `localStorage`
- **Expected UI:** two `profile-note-item` cards are listed (union of both legacy notebooks); the shared territory shows the text with the newest `updatedAt`.
- **Expected persistence:** `localStorage['ministry-maps.territory-notes']` holds the merged notes; `ministry-maps.territory-notes.guest` and `ministry-maps.territory-notes.<adminUid>` are both removed (`null`) and never recreated.
- **Priority:** P1 · **Coverage:** `profile.spec.ts` + `local-storage-territory-note-datasource.service.spec.ts` (also covers keeping legacy keys intact when migration cannot write to storage)

#### UC-PROF-17 — Opening a `.mmnotes` file launches the installed app on the restore dialog

- **Actor:** publisher with the PWA installed (Chromium desktop, File Handling API)
- **Route:** `/profile/notes` (the manifest `file_handlers` action)
- **Steps:** 1. open a `.mmnotes` file from the OS
- **Expected UI:** the app opens on `/profile/notes` and the `Restaurar notas` dialog is already showing the comparison; the notebook is still untouched until `Substituir notas`
- **Edge cases:** browsers without the File Handling API simply download the file; `Restaurar backup` covers them
- **Priority:** P2 · **Gaps:** not automatable in Playwright — verify manually

## Testability gaps (summary)

- Zero `data-testid`s exist on `/profile` — the identity card, its initials/name/badge/congregation fields,
  the congregation-switch section and `<select>`, and the `SAIR` button must all be selected by CSS class
  or verbatim pt-BR text.
- Harness extensions needed: `signInAs` only supports `'admin'`/`'publisher'` — every `SUPERINTENDENT`/
  `APP_ADMIN` scenario in this document (`UC-PROF-05`, `UC-PROF-06`, `UC-PROF-07`, `UC-PROF-08`) needs a new
  seeded user and `ROLE_UIDS` entry before it can be automated end-to-end.
- Documented current-behaviour-vs-defect items (see the corresponding entry for the assertion to make
  today): `UC-PROF-07` (no-congregation guard is unreachable dead code from the UI), `UC-PROF-08` (unauthorized
  congregation-switch error is thrown but never surfaced to the user).
- `UC-PROF-06` documents a nuance that a future author must not conflate with `UC-CFG-11`: switching
  congregation on `/profile` **does** call `UserStateService.setUser(...)`, so a same-tab navigation
  (without a hard reload) already sees the new state: it is `/configuration`'s city-rename save that skips
  `setUser` and truly requires a reload.

## Sources

- `apps/ministry-maps/src/app/features/profile/pages/profile-page/profile-page.component.ts`
- `apps/ministry-maps/src/app/features/profile/pages/profile-page/profile-page.component.html`
- `apps/ministry-maps/src/app/features/profile/bo/profile.bo.ts`
- `apps/ministry-maps/src/app/features/profile/pages/profile-notes-page/profile-notes-page.component.ts` (and `.html`, `.scss`)
- `apps/ministry-maps/src/app/features/profile/components/notes-restore-dialog/notes-restore-dialog.component.ts`
- `apps/ministry-maps/src/app/features/territory/bo/territory-notes/territory-notes.bo.ts`
- `apps/ministry-maps/src/app/shared/utils/save-file.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-personal-note/territory-personal-note.component.ts`
- `apps/ministry-maps/src/app/features/profile/components/change-congregation.component.ts`
- `apps/ministry-maps/src/app/features/profile/profile-routes.ts`
- `apps/ministry-maps/src/app/state/user.state.service.ts`
- `apps/ministry-maps/src/app/repositories/firebase/firebase-congregation-datasource.service.ts`
- `apps/ministry-maps/src/app/repositories/firebase/firebase-user-datasource.service.ts`
- `apps/ministry-maps/src/app/repositories/user.repository.ts`, `congregation.repository.ts`
- `apps/ministry-maps/src/app/shared/utils/user-utils.ts`
- `apps/ministry-maps/src/app/core/features/auth/services/auth.service.ts`
- `apps/ministry-maps/src/app/repositories/firebase/firebase-auth-datasource.service.ts`
- `libs/common-ui/src/lib/components/confirm-dialog/confirm-dialog.component.ts`
- `apps/ministry-maps/src/app/features/territory/pages/territories-page/territories-page.component.ts`
- `apps/ministry-maps/src/app/app-routes.ts`
- `apps/ministry-maps/src/models/enums/role.ts`
- `apps/ministry-maps/e2e/seed/default.seed.ts`, `e2e/config/auth.config.ts`
- `apps/ministry-maps/docs/README.md`, `docs/domain/data-model.md`, `docs/domain/roles-and-permissions.md`, `docs/domain/glossary.md`
