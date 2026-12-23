# Work / receiving designations (`UC-WORK`)

This document describes the behavioural use cases for `/work/:id` (the router param is literally named
`id`, not `designationId`, but it is a designation id) — the bare, unauthenticated link a publisher receives to work a list of territories ("designação"). **Actor:** any holder of the link, most often
`PUBLISHER`, but the route carries **no guard** (`data: { roles: ['*'] }` on `WorkModule`, and `WorkRoutesModule`
attaches none either) — anonymous visitors and every signed-in role reach the identical page. Field/model shapes referenced below are defined in [`../domain/data-model.md`](../domain/data-model.md) (read **§4.1**
and **§4.2** first — they already document the dual-history contract and the frozen-snapshot contract this whole feature depends on); pt-BR ↔ English vocabulary and the dialog's verbatim labels are in
[`../domain/glossary.md`](../domain/glossary.md#3-visit-dialog-labels-concluir-visita--editar-visita).

> **Seeding note.** `seed.factories.buildDesignationTerritory()` defaults `history` to `[]`, and the designation
> read converter (`convertHistoryDateFirebaseTimestampToDate` in `firebase-designation-datasource.service.ts`)
> safely maps a missing `history` field to `[]` (`t.history?.map(...) ?? []`) — a legacy embedded territory
> without `history` no longer crashes `/work/:id` (the old crash spec `UC-WORK-04` is deprecated and removed).
> Pass explicit `history` entries on `buildDesignationTerritory(...)` only when a test needs prior visit entries.

**Quick reference — the two expiry flags `WorkPageComponent` computes in `ngOnInit`:**

| Flag         | Formula                                                                         | Drives                                                                                                  |
| ------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `isDisabled` | `designation?.expiresAt ? designation.expiresAt.getTime() < Date.now() : false` | the info note (`@if (isDisabled)`); the checkbox/edit/undo `disabled` input on `kingdom-apps-work-item` |
| `isBlocked`  | `isDisabled && !!designation.settings?.shouldDesignationBlockAfterExpired`      | only the maps button's `disabled` input on `kingdom-apps-work-item`                                     |

Read that table before writing any expiry test (UC-WORK-20/21): the naming suggests `isBlocked` gates everything, but it only ever gates the maps affordance.

### Opening the designation link

#### UC-WORK-01 — Anonymous open of a valid, active designation renders its territories

- **Actor:** Anonymous (no session, no cookies)
- **Route:** `/work/:id`
- **Preconditions (seed):** `seed.factories.buildDesignation({ id: 'd-active', congregationId: seed.ids.congregation, createdBy: seed.ids.adminUser, expiresAt: <7 days in the future>, territories: [seed.factories.buildDesignationTerritory({ id: seed.ids.territories[0], congregationId: seed.ids.congregation, city: 'São Paulo', address: 'Rua das Acácias, 45 - Pinheiros', history: [] })] })`
- **Steps:** 1. `page.goto('/work/d-active')` with no prior sign-in → 2. wait for the loading state to clear
- **Expected UI:** the `Loading...` text (`@if (isLoading)`) disappears; a `Territórios` (`t-headline4`) heading appears; one `kingdom-apps-work-item` row renders showing `territory.address` (`Rua das Acácias, 45 - Pinheiros`) as its title, `territory.city` (`São Paulo`) in the footer and the Personal Note row (`work-item-note`) directly on the card (UC-WORK-32); no login prompt, no redirect — the URL stays `/work/d-active`
- **Expected persistence:** N/A read-only open — assert no write occurred: `db.getDoc(db.collections.designations, 'd-active').territories[0].status === 'PENDING'` (unchanged)
- **Edge cases:** the page never calls any auth API before rendering — `DesignationRepository.getById` is the only network call in `ngOnInit`
- **Priority:** P0 · **Gaps:** no `data-testid` anywhere on this screen; select the row by its address text

#### UC-WORK-02 — Non-existent designation id renders a blank page forever, no error

- **Actor:** Anonymous
- **Route:** `/work/:id`
- **Preconditions (seed):** none (do not seed a designation with this id)
- **Steps:** 1. `page.goto('/work/does-not-exist')`
- **Expected UI:** `docData` on a missing doc emits `undefined`, so `designation` stays `undefined`; `isLoading` still flips to `false` (the `tap` runs on every `next`, including `undefined`); the `@if (designation)` block never renders — the page shows a bare `<main class="container">` with nothing inside, no error text, no "not found" copy, no spinner stuck on screen
- **Expected persistence:** `db.getDoc(db.collections.designations, 'does-not-exist')` is `undefined`
- **Edge cases:** there is no `catchError`/error UI anywhere in `WorkPageComponent.ngOnInit` for this path — do not assert an error message, none exists
- **Priority:** P1 · **Gaps:** no `data-testid`/landmark to assert "empty state reached"; assert absence of the `Territórios` heading instead

#### UC-WORK-04 (deprecated) — Embedded territory without a `history` array crashes the read pipeline (fixed)

- **Status:** deprecated — removed from `work-designation.spec.ts`. Fixed in commit `8d8440d` (`fix(ministry-maps): handle optional territory history`): `convertHistoryDateFirebaseTimestampToDate` now maps `t.history?.map(...) ?? []` and downstream readers (`work.bo.ts`, `work-page.component.ts`, `work-item.component.ts`) use optional chaining on `history`.
- **Current behaviour:** opening `/work/:id` on a designation whose embedded territory omits `history` completes loading (`work-loading` hidden) and renders the territory rows normally with empty visit history (`status` stays `PENDING`, no write on open). `buildDesignationTerritory()` also defaults `history: []`. The `UC-WORK-04` id is kept here only to reserve the number (never reused).
- **Priority:** — (no test)

#### UC-WORK-05 — Rendering reflects the frozen embedded snapshot, not the live territory doc

- **Actor:** Anonymous
- **Route:** `/work/:id`
- **Preconditions (seed):** a territory `seed.factories.buildTerritory({ id: 'src-territory', congregationId: seed.ids.congregation, address: 'Rua Original, 1', history: [] })`; a designation embedding it via `seed.factories.buildDesignationTerritory({ id: 'src-territory', congregationId: seed.ids.congregation, address: 'Rua Original, 1', history: [] })`, `expiresAt: <future>` — then, **after** `seed.write`, mutate/delete `src-territory` directly (`db.firestore.collection('territories').doc('src-territory').update({ address: 'Rua Editada, 2' })` or delete it entirely)
- **Steps:** 1. edit (or delete) `territories/src-territory` via the Admin SDK → 2. `page.goto('/work/<designationId>')`
- **Expected UI:** the row still shows `Rua Original, 1` (the address embedded at designation-creation time), even though `territories/src-territory` now reads `Rua Editada, 2` or does not exist at all — `DesignationRepository.getById` never reads the `territories` collection
- **Expected persistence:** `db.getDoc(db.collections.territories, 'src-territory').address === 'Rua Editada, 2'` (or `undefined` if deleted) while `db.getDoc(db.collections.designations, id).territories[0].address === 'Rua Original, 1'` — the two documents diverge on purpose
- **Edge cases:** the visit **write-back** on completion still targets the real `territories/src-territory` id (see UC-WORK-23) — if that parent doc was deleted, `TerritoryRepository.update` (`updateDoc`) rejects because the document no longer exists; that failure path is unobserved by the UI (`concat([...]).pipe(retry(2))` in `handleTerritoryUpdated` is **never subscribed to**, see UC-WORK-23's gap note)
- **Priority:** P1 · **Gaps:** none beyond the general selector gap

#### UC-WORK-06 — Signed-in admin sees an identical, unguarded page

- **Actor:** Admin
- **Route:** `/work/:id`
- **Preconditions (seed):** same as UC-WORK-01
- **Steps:** 1. `signInAs('admin')` → 2. `page.goto('/work/d-active')`
- **Expected UI:** identical DOM to UC-WORK-01 — same heading, same row, same enabled checkbox; nothing in `WorkPageComponent`/`WorkRoutesModule` reads the signed-in user or role
- **Expected persistence:** `db.getDoc(db.collections.users, seed.ids.adminUser).role === 'ADMIN'` (context only — role is never consulted by this route)
- **Edge cases:** the header still shows the logged-in chrome (`Meu Perfil` link) around the `<router-outlet>`, but the work content itself is role-agnostic (Personal Notes use the single device notebook regardless of user/role); a signed-in `PUBLISHER` behaves the same way too
- **Priority:** P2 · **Gaps:** none

### Completing a visit — the four outcomes

#### UC-WORK-07 — Complete a visit as "Morador contatado" (`SPOKE`, `0`)

- **Actor:** Publisher (no auth required)
- **Route:** `/work/:id`
- **Preconditions (seed):** `seed.factories.buildDesignation({ id: 'd-spoke', congregationId: seed.ids.congregation, createdBy: seed.ids.adminUser, expiresAt: <future>, territories: [seed.factories.buildDesignationTerritory({ id: 'tid-1', congregationId: seed.ids.congregation, history: [] })] })`; `seed.factories.buildTerritory({ id: 'tid-1', congregationId: seed.ids.congregation, history: [] })`
- **Steps:** 1. open `/work/d-spoke` → 2. click the row's checkbox (`handleCheck`) → 3. dialog title `Concluir Visita` opens with `Morador contatado` pre-selected (form default) → 4. leave `Aceitou revisita` unticked and `Seu Nome` empty → 5. click `Concluir`
- **Expected UI:** dialog closes; the row disappears from "Territórios" and reappears under a new `Concluídos` (`t-headline4`) heading, now showing the eraser icon instead of a checkbox
- **Expected persistence:** `db.getSubcollectionDocs(db.collections.territories, 'tid-1', db.historySubcollection)` gains one doc with `{ visitOutcome: 0, isRevisit: false, name: '' }` and no `notes` key; `db.getDoc(db.collections.designations, 'd-spoke').territories[0].status === 'DONE'`; `db.getDoc(db.collections.territories, 'tid-1').lastVisit` is a fresh `Timestamp`
- **Edge cases:** the visit id is `Date.now().toString()` at click time — two visits completed within the same millisecond (unlikely in a real browser) would collide on id
- **Priority:** P0 · **Gaps:** no `data-testid` on the checkbox, the dialog, or any radio; select radios by their pt-BR label text via `kingdom-apps-icon-radio`

#### UC-WORK-08 — Complete a visit as "Ninguém atendeu" (`NOT_ANSWERED`, `1`)

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** same shape as UC-WORK-07, fresh id `d-not-answered` / `tid-2`
- **Steps:** 1. open the link → 2. check the row → 3. select `Ninguém atendeu` → 4. `Concluir`
- **Expected UI:** same completion transition as UC-WORK-07
- **Expected persistence:** the new `territories/tid-2/history/{visitId}` doc has `visitOutcome: 1`; `designations/{id}.territories[0].status === 'DONE'`
- **Edge cases:** this outcome carries no special alert semantics on this screen — the "unresolved NOT_ANSWERED" alert badge is a `/territories`-only concept (see `../features/territories-management.md`), and `isResolved` is never set by this dialog (it stays `undefined` on every visit created here)
- **Priority:** P1 · **Gaps:** same selector gap as UC-WORK-07

#### UC-WORK-09 — Complete a visit as "Morador mudou de endereço" (`MOVED`, `2`)

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** same shape, fresh id `d-moved` / `tid-3`
- **Steps:** 1. open the link → 2. check the row → 3. select `Morador mudou de endereço` → 4. `Concluir`
- **Expected UI:** same completion transition
- **Expected persistence:** the new history doc has `visitOutcome: 2`
- **Edge cases:** as with UC-WORK-08, `isResolved` is not written here — a `MOVED` outcome recorded from `/work/:id` needs a separate `/territories` action to ever gain `isResolved: true`
- **Priority:** P1 · **Gaps:** same selector gap as UC-WORK-07

#### UC-WORK-10 — Complete a visit as "Morador pediu para não ser visitado" (`ASKED_TO_NOT_VISIT_AGAIN`, `3`)

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** same shape, fresh id `d-no-visit` / `tid-4`
- **Steps:** 1. open the link → 2. check the row → 3. select `Morador pediu para não ser visitado` → 4. `Concluir`
- **Expected UI:** same completion transition
- **Expected persistence:** the new history doc has `visitOutcome: 3`
- **Edge cases:** `VisitOutcomeEnum.REVISIT` (`4`) is never reachable through this dialog — there is no fifth radio; do not write a test expecting it
- **Priority:** P1 · **Gaps:** same selector gap as UC-WORK-07

### Revisit & publisher name

#### UC-WORK-11 — "Aceitou revisita" makes "Seu Nome" required and blocks submit

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** same shape as UC-WORK-07, fresh id `d-revisit` / `tid-5`
- **Steps:** 1. open the link → 2. check the row → 3. tick `Aceitou revisita` (`#revisit-checkbox`) → 4. leave `Seu Nome` (`#publisher-name`) empty → 5. observe → 6. type a name → 7. `Concluir`
- **Expected UI:** immediately after step 3, the `Seu Nome` label gains a red `*`; the `Concluir` button becomes `disabled` (`[disabled]="form.invalid"`); the moment the empty `name` control is touched/invalid, the text `Por favor, coloque o seu nome` appears under the input; after step 6 the message disappears and `Concluir` re-enables
- **Expected persistence:** before step 6, no write happens (button is disabled, form never submits); after step 7, the new history doc has `isRevisit: true`, `name: '<typed name>'`
- **Edge cases:** unticking `Aceitou revisita` again clears the `required` validator (`_setIsRevisitListener`) — a previously-invalid empty name becomes valid immediately, re-enabling `Concluir` without the message
- **Priority:** P0 · **Gaps:** no `data-testid` on the submit button or the error message span; select via `#revisit-checkbox`/`#publisher-name` ids (documented as stable in `glossary.md §6`) and the exact message text

#### UC-WORK-12 — Publisher name stays optional when revisit is not accepted

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** same shape, fresh id `d-no-revisit` / `tid-6`
- **Steps:** 1. open the link → 2. check the row → 3. leave `Aceitou revisita` unticked and `Seu Nome` empty → 4. `Concluir`
- **Expected UI:** `Concluir` is enabled the whole time (the `name` control has no validator by default); no error message ever renders; the dialog closes
- **Expected persistence:** the new history doc has `isRevisit: false`, `name: ''`
- **Edge cases:** typing a name while `Aceitou revisita` is unticked is allowed and persists normally — the field is simply optional, not hidden
- **Priority:** P1 · **Gaps:** same selector gap as UC-WORK-11

### Cancel, edit, undo

#### UC-WORK-15 — Cancelling the dialog keeps the territory `PENDING` and writes nothing

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** same shape, fresh id `d-cancel` / `tid-9`
- **Steps:** 1. open the link → 2. check the row → 3. in the dialog, change the outcome → 4. click `Cancelar`
- **Expected UI:** dialog closes (`libDialogClose`, no `dialogRef.close(data)` call); the row remains in `Territórios`, checkbox unchecked
- **Expected persistence:** `db.getSubcollectionDocs(db.collections.territories, 'tid-9', db.historySubcollection)` is still empty; `db.getDoc(db.collections.designations, 'd-cancel').territories[0].status === 'PENDING'`; `db.getDoc(db.collections.territories, 'tid-9').lastVisit` is unchanged (`null`/absent)
- **Edge cases:** the dialog has `disableClose = true`, so `Escape`/backdrop click do **not** close it either — only `Cancelar` or a valid `Concluir` do; a Playwright test that presses `Escape` expecting the dialog to close will fail
- **Priority:** P0 · **Gaps:** none beyond the general selector gap

#### UC-WORK-16 — Editing the last visit preserves its id and date, only edited fields change

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** a `DONE` designation territory and its matching live territory, both with one visit of known id and date and outcome `SPOKE`.
- **Steps:** 1. open the link → 2. under `Concluídos`, click the pencil → 3. confirm `Editar Visita` is pre-filled from the last visit → 4. select `Ninguém atendeu` → 5. `Atualizar`
- **Expected UI:** submit label reads `Atualizar` (not `Concluir`); dialog closes
- **Expected persistence:** the territory history subcollection, parent `recentHistory`, and designation's embedded `history` each contain one visit with the original id and date, the new outcome (`NOT_ANSWERED`), and no `notes` key.
- **Edge cases:** `handleEdit` operates on `this.territory.history` (the **designation-embedded** array), not the real subcollection — if the embedded snapshot's `history` ever diverges from the subcollection (e.g. UC-WORK-23's overwrite defect), editing "the last visit" edits the embedded copy, and the write-back still targets the real doc by the same reused `id`, so the two stay in sync only because the id/date are carried over unchanged
- **Priority:** P1 · **Gaps:** no `data-testid` on the pencil button; select via its `lib-icon-button` + `pencil-lined` icon or DOM order

#### UC-WORK-17 — Undoing ("Apagar Visita") a completed visit reverts status and removes the history doc

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** a designation with one `DONE` embedded territory carrying exactly one `history` entry (same shape as UC-WORK-16, fresh ids `d-undo` / `tid-11` / `visit-11`)
- **Steps:** 1. open the link → 2. click the eraser icon on the done row (`handleUndo`) → 3. confirmation dialog title `Apagar Visita`, body `Você gostaria de apagar essa visita?` then `Isso vai apagar todos os dados que você preencheu.` → 4. `Confirmar`
- **Expected UI:** the row moves back from `Concluídos` to `Territórios`, showing the plain checkbox again
- **Expected persistence:** `db.getSubcollectionDocs(db.collections.territories, 'tid-11', db.historySubcollection)` is now empty (the `visit-11` doc is deleted); `db.getDoc(db.collections.designations, 'd-undo').territories[0].status === 'PENDING'`; `db.getDoc(db.collections.territories, 'tid-11').lastVisit` becomes `null` — `WorkBO.undoLastVisitChanges` computes it from the (now empty) remaining history, **it is not recomputed by the repository itself** ([`data-model.md §4.1`](../domain/data-model.md#41-dual-history-subcollection-vs-recenthistory-vs-lastvisit)); `recentHistory` loses the matching entry (filtered by id inside `TerritoryRepository.deleteVisitHistory`, a call independent of the `lastVisit` write)
- **Edge cases:** clicking `Cancelar` in the confirmation dialog leaves everything untouched; undoing when the embedded `history` has **more than one** entry is a race — `WorkBO`'s own `territoryRepository.update()` call and `deleteVisitHistory`'s internal `update()` call both write `recentHistory` concurrently (`forkJoin`), so the final value depends on which `updateDoc` lands last — do not write a strict-ordering assertion for that case, only for the single-entry case above
- **Priority:** P1 · **Gaps:** no `data-testid` on the eraser button or the confirm dialog buttons; use `title="Apagar Visita"` and the exact body text

### Conditional affordances

#### UC-WORK-18 — History icon button is present in the footer button group only when the embedded territory carries `history`

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** two rows in the same designation — one `buildDesignationTerritory({ id: 'tid-12', history: [] })` (empty array, not omitted) and one `buildDesignationTerritory({ id: 'tid-13', history: [seed.factories.buildVisitHistory({ visitOutcome: 0, isRevisit: true, name: 'Roberto' })] })`
- **Steps:** 1. open the link → 2. inspect both rows' footer button groups
- **Expected UI:** `tid-12`'s row has **no** clock/history icon button; `tid-13`'s row has it — an icon-only `lib-icon-button` (`work-item-history`, `time-17` icon, `buttonIconColor`) placed horizontally inside `.work-item__footer .work-item__buttons-container` next to Maps (and Edit on done rows), not on its own row below the note. Clicking opens `Histórico de Visitas` (`HistoryDialogComponent`) showing one row: outcome icon on the left, `Roberto` title over the visit date subtitle, and a `Revisita` badge on the right (title falls back to `Sem nome` when `name` is empty); footer button `Fechar`.
- **Expected persistence:** opening history is read-only. The first territory still has `history: []`; the second still has one entry.
- **Edge cases:** the dialog's list comes from `territory.history.slice().reverse()` — the **embedded** array, not `getTerritoryVisitHistory(id)` against the subcollection ([`data-model.md §4.2`](../domain/data-model.md#42-designation-territories-are-frozen-snapshots)); a visit added to the real subcollection by some other means (e.g. directly via `/territories`) after the designation was created never appears here
- **Priority:** P1 · **Coverage:** `work-item.component.spec.ts` (direct child of `.work-item__buttons-container` with Edit and Maps, icon-only `time-17`, no `.work-item__history` row, click opens dialog, hidden when `history` empty), `work-designation.spec.ts` (`work-item-history` inside footer `.work-item__buttons-container` with `flex-direction: row`, opens `HistoryDialogComponent` with rows)

#### UC-WORK-19 — ⚠ Maps button is gated by `mapsLink`, but on Chromium it navigates the same tab, not a popup

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** two rows — one `buildDesignationTerritory({ id: 'tid-14', history: [] })` with **no** `mapsLink`, one `buildDesignationTerritory({ id: 'tid-15', history: [], mapsLink: 'https://maps.app.goo.gl/example' })`
- **Steps:** 1. open the link → 2. inspect both rows → 3. click the maps icon on `tid-15`'s row
- **Expected UI:** `tid-14`'s row has no maps button at all (`@if (territory.mapsLink)`); `tid-15`'s row has it. `handleOpenMaps` calls `openGoogleMapsHandler`, which branches on `navigator.userAgent` (`getAgentBrowser`): **Chrome/Chromium** (Playwright's default browser reports as Chrome) calls `window.open(sanitizedLink, '_self')` — this **replaces the current tab's location**, it does **not** open a new tab/window. Only Firefox/Safari/unknown branches use `'_blank'` (a real popup), and Samsung builds an `intent://` URL. **Today's reality on the default Chromium project:** `page.waitForEvent('popup')` will **never** fire; the correct technique is `page.waitForURL(sanitizedLink)` or a `page.route`/`page.on('request')` intercept, or stubbing `window.open` before the click (`page.exposeBinding`/`addInitScript` to record the call instead of letting it navigate away from the emulator app)
- **Expected persistence:** N/A (no write); assert `db.getDoc(db.collections.designations, id).territories` — `tid-14` entry has no `mapsLink` key, `tid-15` entry has `mapsLink === 'https://maps.app.goo.gl/example'`
- **Edge cases:** if a spec's Playwright project is configured for `firefox`/`webkit`, the popup technique **does** apply there (`_blank` branch) — the correct technique is browser-project-dependent, not universal
- **Priority:** P1 · **Gaps:** `⚠ suspected defect`/testability trap — document both techniques; no `data-testid` on the maps button, select by icon (`map-5`)

### Expiry & blocking

#### UC-WORK-20 — Expired designation with `shouldDesignationBlockAfterExpired: true` blocks every action

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** `seed.factories.buildDesignation({ id: 'd-blocked', congregationId: seed.ids.congregation, createdBy: seed.ids.adminUser, expiresAt: new Date('2020-01-01'), settings: { shouldDesignationBlockAfterExpired: true }, territories: [seed.factories.buildDesignationTerritory({ id: 'tid-16', congregationId: seed.ids.congregation, history: [] })] })`
- **Steps:** 1. open `/work/d-blocked`
- **Expected UI:** an info note (`lib-note type="info"`) renders with the exact text `Essa designação está desabilitada. Por favor peça ao seu SG uma designação nova.`; the row's checkbox is `disabled`; if the row also had a `mapsLink`, that button is `disabled` too (`isBlocked = isDisabled && settings.shouldDesignationBlockAfterExpired`, both `true` here)
- **Expected persistence:** clicking the disabled checkbox produces no write — `db.getSubcollectionDocs(db.collections.territories, 'tid-16', db.historySubcollection)` stays empty after the interaction attempt
- **Edge cases:** this is exactly the shape of the **default baseline** `seed-designation` (already expired, already blocking) — it is expired and blocking just like `seed-designation`, so do not reuse `seed.ids.designation` for active-expiry assertions
- **Priority:** P0 · **Gaps:** no `data-testid` on the note; match `lib-note`'s rendered text

#### UC-WORK-21 — ⚠ Expired designation with `shouldDesignationBlockAfterExpired: false` still disables the checkbox

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** same as UC-WORK-20 but `settings: { shouldDesignationBlockAfterExpired: false }`, ids `d-expired-nonblocking` / `tid-17`, and give `tid-17` a `mapsLink`
- **Steps:** 1. open `/work/d-expired-nonblocking`
- **Expected UI:** the same info note renders (`@if (isDisabled)` only checks expiry, **not** the setting) — reading the note alone, a user would assume the page is unusable either way. **Today's reality:** the row's checkbox is **still `disabled`**, because `WorkPageComponent` passes `[disabled]="isDisabled"` (expiry alone) to `kingdom-apps-work-item`, and the checkbox/edit/undo buttons all bind to that same `disabled` input — **not** to `blocked`. Only the maps button binds to `[blocked]="isBlocked"` (`isDisabled && settings.shouldDesignationBlockAfterExpired`), which is `false` here, so **only the maps button is actually enabled**
- **Expected persistence:** clicking the (disabled) checkbox produces no write, exactly like the blocking case: `db.getSubcollectionDocs(db.collections.territories, 'tid-17', db.historySubcollection)` stays empty
- **Edge cases:** this contradicts the intuitive reading of `shouldDesignationBlockAfterExpired: false` as "still fully usable after expiry" — in reality it only changes whether the **maps** button is clickable; the primary "complete a visit" action never re-enables once `expiresAt` has passed, regardless of this setting
- **Priority:** P1 · **Gaps:** `⚠ suspected defect` — `disabled` should likely be gated by `isBlocked`, not `isDisabled`, for the checkbox/edit/undo; test must assert the checkbox is disabled and only the maps button is enabled, not that the page is "fully usable"

### Completion state & full write-back

#### UC-WORK-22 — Completing every territory shows the "Parabéns!" all-done state

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** a designation with exactly one `PENDING` embedded territory, `history: []`, fresh ids `d-alldone` / `tid-18`, `expiresAt` in the future
- **Steps:** 1. open the link → 2. check the row, complete with any outcome → 3. `Concluir`
- **Expected UI:** the `Territórios` heading and the pending list disappear entirely; in their place: heading `Parabéns!` (`t-headline2`) and paragraph `Todos os territórios foram concluidos, que Jeová abençoe seu trabalho!` (verbatim, including the missing accent on "concluidos" in the source); the `Concluídos` section still renders below with the one done row
- **Expected persistence:** `db.getDoc(db.collections.designations, 'd-alldone').territories.every(t => t.status === 'DONE')` is `true`
- **Edge cases:** the "all done" copy is driven purely by `territories.length === 0` (the client-side `PENDING` bucket), not by any designation-level `status` field — a designation object has no own `status`
- **Priority:** P1 · **Gaps:** none beyond the general selector gap

#### UC-WORK-23 — ⚠ Full write-back of a completed visit can overwrite pre-existing `recentHistory`

- **Actor:** Publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** `seed.factories.buildTerritory({ id: 'tid-19', congregationId: seed.ids.congregation, history: [seed.factories.buildVisitHistory(), seed.factories.buildVisitHistory(), seed.factories.buildVisitHistory(), seed.factories.buildVisitHistory(), seed.factories.buildVisitHistory()] })` (5 existing visits, so the seeder's own `recentHistory` computation fills all 5 slots); a designation embedding `seed.factories.buildDesignationTerritory({ id: 'tid-19', congregationId: seed.ids.congregation, history: [] })` (the **designation's own** history starts empty, `expiresAt` future) — this is the realistic shape for a freshly-created designation over an already-visited territory
- **Steps:** 1. open the link → 2. check the row, pick any outcome, `Concluir` (the **6th** visit overall for this territory, but the 1st inside this designation)
- **Expected UI:** the row moves to `Concluídos` as usual
- **Expected persistence:** `db.getSubcollectionDocs(db.collections.territories, 'tid-19', db.historySubcollection)` now has **6** docs (the new one added via `setVisitHistory`, the previous 5 untouched — subcollection writes are additive); `db.getDoc(db.collections.territories, 'tid-19').lastVisit` is the new visit's timestamp; `db.getDoc(db.collections.designations, id).territories[0].status === 'DONE'`. **`recentHistory` reality:** `handleTerritoryUpdated` calls `territoryRepository.update(territory)` with `territory.history` equal to the **designation-embedded** array only (`[...(this.territory.history ?? []), newEntry]` — here just `[newEntry]`, length 1), so `TerritoryRepository.update` recomputes `recentHistory = [newEntry]` — **the parent doc's `recentHistory`, which held 5 entries a moment ago, is overwritten down to a single entry.** Assert `db.getDoc(db.collections.territories, 'tid-19').recentHistory.length === 1` today, **not** 5 and **not** 6-capped-to-5
- **Edge cases:** this only happens because the designation's embedded `history` does not carry the territory's pre-existing visits — a designation created by the app immediately after those 5 visits (same session) might embed them and avoid this; this catalog covers only what the seeded, decoupled scenario above produces
- **Priority:** P0 · **Gaps:** `⚠ suspected defect` — `update()`'s "last 5, ascending" recompute silently drops history the caller doesn't know about; test must assert the overwrite (`length === 1`), which is the opposite of a "5-entry cap" and is the actual regression risk this entry exists to lock in

#### UC-WORK-24 — Non-existent designation id renders designation not-found screen

- **Actor:** Anonymous
- **Route:** `/work/:id`
- **Preconditions (seed):** none (do not seed a designation with this id)
- **Steps:** 1. `page.goto('/work/<non-existent-id>')`
- **Expected UI:** `isNotFound` becomes `true`; the `<kingdom-apps-designation-not-found>` component renders with heading `Designação não encontrada` (`data-testid="designation-not-found-heading"`) and body copy explaining that the designation may have expired or been removed, instructing the publisher to contact their Group Overseer (SG); neither the `Territórios` nor the `Concluídos` section renders.
- **Expected persistence:** `db.getDoc(db.collections.designations, '<non-existent-id>')` is `undefined`
- **Priority:** P0 · **Gaps:** none (`data-testid="work-designation-not-found"`, `data-testid="designation-not-found-heading"`, `data-testid="designation-not-found-icon"` present)

The visit write-back now performs a fourth sequenced write to the header progress summary. Its error is swallowed by
`WorkBO`, so a missing legacy summary does not raise the publisher alert.

#### UC-WORK-25 — Completing a visit writes the latest outcome to progress

- **Actor:** Anonymous publisher
- **Route:** `/work/:id`
- **Expected persistence:** `territories.{designationId}_{territoryId}` stores the outcome and completion timestamp.
- **Priority:** P0 · **Coverage:** `work-designation.spec.ts`

#### UC-WORK-26 — Editing a visit overwrites its progress outcome

- **Actor:** Anonymous publisher
- **Route:** `/work/:id`
- **Expected persistence:** The same territory map key contains the edited outcome.
- **Priority:** P1 · **Coverage:** `work-designation.spec.ts`

#### UC-WORK-27 — Undo removes the progress entry

- **Actor:** Anonymous publisher
- **Route:** `/work/:id`
- **Expected persistence:** The territory key is deleted while the existing undo writes complete.
- **Priority:** P1 · **Coverage:** `work-designation.spec.ts`

#### UC-WORK-28 — Legacy designation without a header completes normally

- **Actor:** Anonymous publisher
- **Route:** `/work/:id`
- **Expected persistence:** Visit completes and no progress document is created.
- **Priority:** P0 · **Coverage:** `work-designation.spec.ts`

#### UC-WORK-29 — Missing legacy progress does not alert the publisher

- **Actor:** Anonymous publisher
- **Route:** `/work/:id`
- **Expected persistence:** Visit completes; missing summary remains absent and does not fail the write-back flow.
- **Priority:** P1 · **Coverage:** `work-designation.spec.ts`

#### UC-WORK-30 — Completing, editing, and undoing a visit preserves current territory city and metadata

- **Actor:** Anonymous publisher
- **Route:** `/work/:id`
- **Preconditions (seed):** A territory and active designation seeded with initial `city` / `address` / `note` / `positionIndex`, followed by a direct Firestore update mutating `territories/{id}` (`city`, `address`, `note`, `positionIndex`) after the designation snapshot was created.
- **Steps:** 1. Open `/work/:id` and complete the visit → 2. Edit the completed visit's outcome → 3. Undo the completed visit
- **Expected persistence:** Completing, editing, and undoing the visit update only `lastVisit` and `recentHistory` on `territories/{id}`; the parent territory's updated `city`, `address`, `note`, and `positionIndex` remain intact throughout.
- **Priority:** P0 · **Coverage:** `work-designation.spec.ts`

#### UC-WORK-31 — Record a visit and keep the Personal Note on the device

- **Actor:** Publisher with a designation link
- **Route:** `/work/:id`
- **Preconditions (seed):** one pending territory with empty history in an active designation.
- **Steps:** Open `Concluir Visita`, leave `Morador contatado` selected, enter a publisher name, type into `Minhas notas` (`#personal-note`, `work-complete-note`), submit, then open `Histórico de Visitas` on the completed row.
- **Expected UI:** in the dialog, the Personal Note field is still present and pre-filled with any note already saved on the device; the history row shows only the recorded visit and publisher name. Once saved, the note also appears immediately on the completed row (`work-item-note`) via the shared `TerritoryNotesBO` signal.
- **Expected persistence:** `territories/{tid}/history/{visitId}`, `territories/{tid}.recentHistory[0]`, and `designations/{id}.territories[0].history[0]` have the same visit id, outcome and name, and none has a `notes` key. The Personal Note is kept only on the device's notebook (`ministry-maps.territory-notes`), regardless of sign-in state. The shared territory `Observação` (shown as `.work-item__subtitle`) is separate (UC-WORK-30).
- **Edge cases:** edits made inside the dialog's textarea are saved only on submit — `Cancelar` discards dialog edits; an empty note removes the saved one; undoing the visit never touches the note; the note is keyed by territory, so it is already there the next time this territory's dialog opens
- **Priority:** P0 · **Coverage:** `work-designation.spec.ts`

#### UC-WORK-32 — Personal Note is shown and edited directly on the work item

- **Actor:** Publisher with a designation link (anonymous or signed in)
- **Route:** `/work/:id`
- **Preconditions (seed):** an active designation with at least one territory
- **Steps:**
  1. Open `/work/:id` without touching any checkbox → observe each card between the title/`Observação` block and the footer.
  2. Click `work-item-note-edit` → type into `work-item-note-input` → click `work-item-note-edit` (`Concluir edição`) → wait ~1s.
  3. Open `Concluir Visita` via `work-item-checkbox` and check `work-complete-note`, then `Cancelar`.
- **Expected UI:** every `kingdom-apps-work-item` (both pending under `Territórios` and completed under `Concluídos`) renders `<kingdom-apps-territory-personal-note>` inline with `testIdPrefix="work-item"` (`work-item-note` host, `work-item-note-text` `<p>`, `work-item-note-edit` pencil, `work-item-note-input` textarea, `aria-label="Minhas notas"`) — no expand/collapse step needed. `.work-item__content-container` is a compact flex column (`flex-flow: column nowrap`, `justify-content: space-between`, `gap: 0.25rem`, `padding: 0.75rem 0.5rem 0.25rem 1.5rem`) preserving the pre-notes production structure with a slim Personal Note strip inserted above the footer: (1) `work-item__list-tile` (flex row, `align-items: center`, `gap: 1rem`) has the territory icon (`2.5rem`, `flex-shrink: 0`) on the left and `work-item__title` (`territory().address`) plus the `Observação` subtitle only when `territory().note` is non-empty in `work-item__title-subtitle-container` (`gap: 0.25rem`, `min-width: 0`) on the right; (2) `.work-item__personal-note` is a slim grid row (`grid-template-columns: 2.5rem minmax(0, 1fr) auto`, `column-gap: 1rem`, `align-items: center`, `margin-top: 0.75rem`, `margin-bottom: 0.5rem`, `padding-top: 0.5rem` and a 1px top divider — track widths match the list-tile icon+gap so the `note-2` icon centers under the territory icon and note text aligns under the address/Observação, and the edit pencil stays at the right edge; with the container `0.25rem` row gap, the divider sits `1rem` (`10px`) below the first row and the note component is separated from the footer buttons below it by `0.75rem` (`7.5px`) to prevent mis-taps); (3) `work-item__footer` is identical to production (`flex row`, `justify-content: space-between`, `align-items: flex-end`) with `work-item__city` on the left (`margin-bottom: variables.$icon-button-padding` aligning it with the button icons) and `work-item__buttons-container` (`flex-flow: row nowrap`, `gap: 1rem` — horizontal, never vertical) on the right holding `work-item-edit` (done rows), `work-item-maps` and `work-item-history` (icon-only `time-17` button, UC-WORK-18). It shows the note text (`white-space: pre-line`, 4-line clamp + `title` tooltip) or the placeholder `Adicione uma nota pessoal sobre este território.`. Clicking the note text or pencil opens the inline editor and never opens `Concluir Visita` (the note sits outside the checkbox `<label>`). Opening `Concluir Visita` still shows `Minhas notas` (`work-complete-note`, `WorkItemCompleteDialogPage.noteInput`), pre-filled from the same `TerritoryNotesBO` note. An anonymous visitor then opening `/profile/notes` sees the same note in `profile-note-text` (`title` matches).
- **Expected persistence:** inline edits autosave to `TerritoryNotesBO` (keyed by `territory().id` in the single device notebook `ministry-maps.territory-notes`, shared whether anonymous or signed in) 1s after the last keystroke — never to Firestore or the designation snapshot, and never creating legacy `.guest` or `.<uid>` keys (`legacyNotebookKeys(page)` stays `[]`). Cancelling the dialog does not revert an inline-saved note.
- **Priority:** P0 · **Coverage:** `work-designation.spec.ts`

#### UC-WORK-33 — Personal Note added on `/work` by a signed-in user on cold load shows on `/profile/notes`

- **Actor:** Signed-in user (`ADMIN` in test) opening a designation link in a fresh tab, refreshing it, or arriving with a live Firebase session but empty in-memory `UserStateService`
- **Route:** `/work/:id` (then cold load of `/profile/notes`)
- **Preconditions (seed):** an active designation with one territory (`Rua das Flores, 123`); empty `localStorage` for notes
- **Steps:**
  1. Sign in to Firebase Auth (`signInAs('admin')`, still on `/login` with empty `UserStateService`) → open `/work/:id` via `WorkPage.goto` (cold load).
  2. Edit `work-item-note-input` → click `Concluir edição` (`work-item-note-edit`) → wait for autosave.
  3. Cold-load `/profile/notes` via `ProfileNotesPage.goto` (`page.goto`).
- **Expected UI:** step 1 stays on `/work/:id` (no redirect to `/login`); after step 3 `Minhas notas` lists exactly one `profile-note-item` for that address with `profile-note-text` `title` equal to the saved text.
- **Expected persistence:** `localStorage['ministry-maps.territory-notes']` holds the note under `territoryId` after step 2 and still does after step 3, with no legacy `.guest` or `.<uid>` keys created (`legacyNotebookKeys(page)` = `[]` at both checkpoints). Personal Notes use the single device notebook independent of `UserStateService`, so an unhydrated user on cold load can never misfile a note.
- **Priority:** P0 · **Coverage:** `work-designation.spec.ts`

## Testability gaps (summary)

- **Zero `data-testid`s exist on `/work/:id`** — the four app-wide ids (`territories-heading`, `territories-list`,
  `territories-city-filter`, `territory-list-item`) all belong to `/territories`. Every affordance here (checkbox, dialog fields, submit/cancel buttons, pencil/eraser/maps/history icons, the confirm dialog) must be selected by pt-BR text, `title` attributes, or the handful of stable ids (`#revisit-checkbox`,
  `#publisher-name`).
- **Confirmed defects to lock in as today's behaviour, not tomorrow's fix:**
  - UC-WORK-19 — Chromium's `window.open(link, '_self')` branch means `page.waitForEvent('popup')` never fires on the default Playwright project; use `waitForURL` or stub `window.open` instead.
  - UC-WORK-21 — `shouldDesignationBlockAfterExpired: false` does **not** restore the checkbox/edit/undo controls after expiry; only the maps button responds to that setting.
  - UC-WORK-23 — completing a visit for a territory whose designation-embedded `history` doesn't carry its pre-existing visits overwrites `recentHistory` down to just the new entry, discarding older ones that are still present in the real subcollection.
- **Harness gaps:** `signInAs` only covers `'admin'`/`'publisher'` (both behave identically here per UC-WORK-06, so no extension is strictly required for this feature); there is no seed helper to directly mutate an already-written territory mid-test (UC-WORK-05 needs a raw `db.firestore` write, not a
  `seed.write` call, since `seed.write` only ever adds to the pre-test baseline).
- **Native/browser obstacles:** the maps affordance's behaviour is Playwright-project-dependent (see UC-WORK-19); the complete/edit dialog has `disableClose = true`, so `Escape`/backdrop-click tests must not be written expecting a close.

## Sources

- `apps/ministry-maps/src/app/features/work/pages/work-page/work-page.component.ts`
- `apps/ministry-maps/src/app/features/work/pages/work-page/work-page.component.html`
- `apps/ministry-maps/src/app/features/work/components/work-item/work-item.component.ts`
- `apps/ministry-maps/src/app/features/work/components/work-item-complete-dialog/work-item-complete-dialog.component.ts`
- `apps/ministry-maps/src/app/features/work/bo/work.bo.ts`
- `apps/ministry-maps/src/app/features/work/work-routes.module.ts`
- `apps/ministry-maps/src/app/repositories/firebase/firebase-designation-datasource.service.ts`
- `apps/ministry-maps/src/app/repositories/firebase/firebase-territory-datasource.service.ts`
- `apps/ministry-maps/src/app/repositories/designation.repository.ts`, `territories.repository.ts`
- `apps/ministry-maps/src/app/shared/components/dialogs/history-dialog/history-dialog.component.ts`
- `apps/ministry-maps/src/app/shared/utils/open-google-maps.ts`, `user-agent.ts`, `territory-icon-mapper.ts`
- `apps/ministry-maps/src/app/shared/utils/firebase-entity-converter.ts`
- `apps/ministry-maps/src/app/app-routes.ts` (route mount `work` → `FeatureRoutesEnum.WORK`, `data.roles: ['*']`)
- `apps/ministry-maps/src/models/designation.ts`, `territory.ts`, `territory-visit-history.ts`,
  `firebase/firebase-designation-territory-model.ts`, `enums/visit-outcome.ts`, `enums/designation-status.ts`
- `apps/ministry-maps/e2e/seed/default.seed.ts`, `e2e/seed/seeder.ts`, `e2e/seed/factories/designation.factory.ts`
- `apps/ministry-maps/e2e/fixtures/database.fixture.ts`, `e2e/fixtures/auth.fixture.ts`, `e2e/fixtures/index.ts`
- `apps/ministry-maps/docs/README.md`, `docs/domain/data-model.md`, `docs/domain/roles-and-permissions.md`,
  `docs/domain/glossary.md`, `docs/features/territories-management.md`
