# Assigning territories (`UC-ASSIGN`)

This document describes the behavioural use cases for the `/territories/assign` screen: an admin/elder picks territories (optionally scoped by city), submits the form, and the app creates a `designations` doc whose id is shared via a WhatsApp deep link pointing at `/work/:id`. Field/model shapes referenced below are defined in [`../domain/data-model.md`](../domain/data-model.md#23-designation--designationterritory---srcmodelsdesignationts); pt-BR ↔ English vocabulary is in [`../domain/glossary.md`](../domain/glossary.md).

**Route:** `/territories/assign`
**Actors:** `ADMIN`, `ELDER`, `ORGANIZER`, `SUPERINTENDENT`, `APP_ADMIN` can reach the page (guarded at the parent `/territories` path by `canActivateChild: [authGuard]`, `data.roles: TERRITORY_ALLOWED_ROLES`); see
[`../domain/roles-and-permissions.md`](../domain/roles-and-permissions.md). `PUBLISHER` is redirected to
`/welcome`; anonymous visitors are redirected to `/login`.

### Listing and city scope

#### UC-ASSIGN-01 — Page renders for an authorised user: per-city list, default order, disabled submit

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline (`seed-territory-1`/`-3` São Paulo `positionIndex 0`/`2`, `seed-territory-2` Osasco)
- **Steps:** 1. sign in as admin → 2. open `/territories/assign`
- **Expected UI:** heading `Designar Território` (singular, verbatim as written); `<kingdom-apps-city-select>` (`data-testid="assign-city-filter"`) pre-selected to the resolved city (via `CityLocatorService` or `São Paulo` as fallback) and disabled while loading; while territories or city resolution are in-flight, a `<lib-spinner>` (`data-testid="assign-loading"`) is displayed; once loaded, a `kingdom-apps-territory-checkbox` row per territory of that city, ordered by `positionIndex` ascending (`Rua das Acácias...` index 0 above `Rua Harmonia...` index 2); the bottom dock (`kingdom-apps-assign-territories-dock`, `data-testid="assign-dock"`) renders with a counter badge reading `0`, and its submit button (`title="Enviar Designação"`, `data-testid="assign-dock-submit-button"`) renders with a paper-plane icon and is `disabled` because `selectedTerritoriesModel.size === 0`
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-1').positionIndex === 0`; `db.getDoc(db.collections.territories,'seed-territory-3').positionIndex === 2`; no `designations` doc created (`db.getCollectionDocs(db.collections.designations)` still has only `seed-designation`)
- **Edge cases:** this screen reuses `territoriesFilterPipe`/`TERRITORY_SORT_FILTER_CONFIG` verbatim from `/territories` (same sort options `Ordem de Cadastro`/`Última Visita`, same toggles); see [`territories-management.md`](./territories-management.md) for the pipe's exact rules, not repeated here
- **Priority:** P0 · **Gaps:** rows must be located by their rendered address text

#### UC-ASSIGN-02 — City select mirrors `congregation.cities`, "Todas" is a synthetic last option, alphabetical order under "Todas"

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline (`cities: ['São Paulo', 'Osasco']`)
- **Steps:** 1. open `/territories/assign` → 2. inspect the city `<option>`s → 3. select `Osasco` → 4. select `Todas`
- **Expected UI:** options in order `São Paulo`, `Osasco`, `Todas` (`ALL_OPTION`, always last); selecting `Osasco` re-fetches and shows only `Av. dos Autonomistas, 1200 - Centro`; selecting `Todas` fetches via `getAllByCongregation` (no `city` clause) and sorts **alphabetically by `city`** (`territoriesFilterPipe`'s `ALL_OPTION` branch), so Osasco's territory renders before either São Paulo one, ignoring `positionIndex`
- **Expected persistence:** `db.getDoc(db.collections.congregations, seed.ids.congregation).cities` equals `['São Paulo', 'Osasco']` in that order
- **Edge cases:** switching city calls `handleSelectedCityChange`, which resets the search box (`searchInputComponent.resetSearch()`) and re-queries Firestore, but does **not** touch `selectedTerritoriesModel` — see UC-ASSIGN-12
- **Priority:** P0 · **Gaps:** none (city select carries `data-testid="assign-city-filter"`)

#### UC-ASSIGN-03 — Zero-territory congregation: page renders without crashing, submission is impossible

- **Actor:** Admin (harness extension needed — see below)
- **Route:** `/territories/assign`
- **Preconditions (seed):** a **second** congregation (`buildCongregation({ cities: ['São Paulo'] })`) with its own admin user (`buildUser({ role: 'ADMIN', congregationId: <that congregation> })`) and **zero** `territories` docs referencing it
- **Steps:** 1. sign in as that congregation's admin → 2. open `/territories/assign`
- **Expected UI:** the page does **not** crash: heading `Designar Território`, city `<select>` shows `São Paulo` / `Todas`, the checkbox list area renders with **zero** rows (the `@for` over `filteredTerritories$ | async` simply iterates nothing — there is no dedicated "nenhum território" empty-state message, matching the pattern in [`territories-management.md#UC-TERR-03`](./territories-management.md)), and the floating submit button is permanently `disabled` since nothing can ever be ticked — **creating a designation is impossible from this screen for such a congregation**
- **Expected persistence:** `db.queryWhere(db.collections.territories, 'congregationId', '==', <newCongregationId>)` returns `[]`; after the test, `db.getCollectionDocs(db.collections.designations)` is unchanged (still only the default baseline's `seed-designation`, since nothing from the new congregation could be submitted)
- **Edge cases:** this is the explicitly-requested "zero territories" edge case, distinct from UC-ASSIGN-04 below (which is about zero **cities**)
- **Priority:** P0 · **Gaps:** `signInAs` only supports `'admin'`/`'publisher'` bound to the **default** congregation's users; a second congregation's admin has no `ROLE_UIDS` entry today — this whole use case needs a harness extension (a way to `signInAs` an arbitrary seeded uid, or a second named identity) before it can be automated

#### UC-ASSIGN-04 — Empty `cities` array falls back to "Todas"

- **Actor:** Admin (harness extension needed, same as UC-ASSIGN-03)
- **Route:** `/territories/assign`
- **Preconditions (seed):** a congregation with `cities: []` and an admin user of that congregation
- **Steps:** 1. sign in as that admin → 2. open `/territories/assign`
- **Expected UI:** `CityLocatorService.resolvedCity()` resolves to `ALL_OPTION` (`'ALL'`), preventing the `undefined` assignment crash. `fetchTerritories(id, ALL_OPTION)` calls `getAllByCongregation(id)` cleanly, the `<kingdom-apps-city-select>` exposes only `Todas` (`ALL_OPTION` selected), and the page renders gracefully without errors (with `0` checkbox rows and a disabled FAB when the congregation has no territories). While territories or city resolution are in-flight, `<lib-spinner>` (`data-testid="assign-loading"`) is displayed and the city selector is disabled.
- **Expected persistence:** `db.getDoc(db.collections.congregations, id).cities` is `[]`; assert `db.getCollectionDocs(db.collections.designations)` unchanged, same as UC-ASSIGN-03
- **Edge cases:** shares the `CityLocatorService` fallback with [`territories-management.md#UC-TERR-04`](./territories-management.md)
- **Priority:** P2 · **Gaps:** resolved via `CityLocatorService` fallback

### Search, sort and filter

#### UC-ASSIGN-05 — Multi-word search narrows the checkbox list (same pipe as `/territories`)

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline, city `São Paulo`
- **Steps:** 1. open `/territories/assign` → 2. type `acácias` into `lib-search-input`
- **Expected UI:** only `Rua das Acácias, 45 - Pinheiros` remains; clearing the box restores both São Paulo territories
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-1').address === 'Rua das Acácias, 45 - Pinheiros'`
- **Edge cases:** search is case-insensitive but accent-sensitive, and matches the concatenation `address + note` with no separator — see [`territories-management.md#UC-TERR-05`](./territories-management.md) for the exact pipe caveats, which apply identically here
- **Priority:** P1 · **Gaps:** no `data-testid` on the search input

#### UC-ASSIGN-06 — "Estudantes da Bíblia" toggle (default ON) gates bible-student territories from selection

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline (`seed-territory-3` `isBibleStudent: true`), city `São Paulo`
- **Steps:** 1. open `/territories/assign` (both São Paulo territories listed by default) → 2. open the sort/filter dialog (`Ordenar e Filtrar`) → 3. untick `Estudantes da Bíblia` (`Filtrar territórios com estudantes da Bíblia`) → 4. `Aplicar`
- **Expected UI:** `Rua Harmonia, 300 - Vila Madalena` disappears from the list entirely — it cannot be selected while filtered out, even if it was already ticked (the checkbox component itself is removed from the DOM by the `@for`, but the underlying `selectedTerritoriesModel` entry, if any, is **not** cleared)
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-3').isBibleStudent === true`
- **Edge cases:** the toggle default is `true` (`TERRITORY_SORT_FILTER_CONFIG.filterConfigs.initial`), identical to `/territories` — see [`territories-management.md#UC-TERR-09`](./territories-management.md)
- **Priority:** P1 · **Gaps:** no `data-testid` on the toggle

#### UC-ASSIGN-07 — "Territórios que Mudaram" toggle reveals a moved territory, whose selection then prompts a confirmation dialog

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline + 1 extra `buildTerritory({ congregationId: seed.ids.congregation, city: 'São Paulo', history: [] })` whose parent doc is patched (via `db`/admin write, or by seeding `recentHistory` directly if the factory supports it) to carry `recentHistory: [{ visitOutcome: 2, isResolved: false, ... }]` (unresolved `MOVED`)
- **Steps:** 1. open `/territories/assign`, city `São Paulo` (moved territory absent) → 2. sort/filter dialog → 3. tick `Territórios que Mudaram` (`Incluir territórios que mudaram de endereço`) → `Aplicar` → 4. tick the moved territory's checkbox
- **Expected UI:** the moved territory appears only after step 3; ticking it in step 4 opens a `ConfirmDialogComponent` titled `Se Mudou` with body `Um publicador recentemente relatou que esse morador se mudou.` then `Você deseja designar esse território mesmo assim?` and the cross-app `Cancelar`/`Confirmar` buttons (see [`../domain/glossary.md`](../domain/glossary.md#2-cross-app-ui-labels))
- **Expected persistence:** `db.getDoc(...).recentHistory` contains the unresolved `MOVED` (`visitOutcome: 2`) entry; N/A for the dialog itself (client-only)
- **Edge cases:** choosing `Confirmar` keeps the checkbox ticked and `selectedTerritoriesModel` gains the id; choosing `Cancelar` (or closing) runs `TerritoryBO`'s dialog `.closed` subscription with a falsy result and `handleTerritoryCheck` explicitly `.delete()`s the id back out of `selectedTerritoriesModel`, unticking the box
- **Priority:** P1 · **Gaps:** no `data-testid` on the toggle or the confirm dialog buttons

#### UC-ASSIGN-08 — Selecting a territory with an unresolved "asked to not visit again" alert also prompts a confirmation

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** 1 territory with `recentHistory: [{ visitOutcome: 3, isResolved: false, date: <10 months ago> }]` (unresolved `ASKED_TO_NOT_VISIT_AGAIN`)
- **Steps:** 1. open `/territories/assign`, select its city → 2. tick that territory's checkbox
- **Expected UI:** `ConfirmDialogComponent` titled `Não visitar`, body `Esse morador pediu para não ser visitado por uma Testemunha de Jeová.` then `Você deseja designar esse território mesmo assim?`
- **Expected persistence:** `db.getDoc(...).recentHistory` entry has `visitOutcome === 3`, `isResolved: false`
- **Edge cases:** `TerritoryAlertsBO.findImportantAlert` checks `MOVED` before `ASKED_TO_NOT_VISIT_AGAIN` — a territory with both unresolved entries only ever shows the `Se Mudou` dialog; like the `/territories` badge (see [`territories-management.md#UC-TERR-25`](./territories-management.md)), the alert remains active until resolved (no automatic expiration window)
- **Priority:** P1 · **Gaps:** no `data-testid` on the confirm dialog

### Selecting and deselecting territories

#### UC-ASSIGN-09 — Ticking/unticking a checkbox toggles the submit button's disabled state

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline, city `São Paulo`
- **Steps:** 1. open `/territories/assign` → 2. observe the submit FAB is disabled → 3. tick `Rua das Acácias, 45 - Pinheiros` → 4. observe FAB enabled → 5. untick it
- **Expected UI:** FAB `disabled` attribute flips from `true`→`false`→`true` as `selectedTerritoriesModel.size` goes `0`→`1`→`0`; the checkbox itself gets class `territory-checkbox--selected` while ticked
- **Expected persistence:** N/A (pure client state; no write happens until submit) — assert `db.getCollectionDocs(db.collections.designations)` is unchanged throughout
- **Edge cases:** ticking a territory that carries no alert (`findImportantAlert` returns `null`) never opens a confirm dialog — the checkbox state change is immediate
- **Priority:** P0 · **Gaps:** no `data-testid` on the checkbox or the FAB; use the rendered address text / `title="Enviar Designação"`

#### UC-ASSIGN-10 — Declining the "moved" confirmation reverts the checkbox to unchecked

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** same as UC-ASSIGN-07 (1 territory with unresolved `MOVED`, filter toggled to include it)
- **Steps:** 1. tick the moved territory's checkbox → 2. in the `Se Mudou` dialog, click `Cancelar`
- **Expected UI:** the checkbox visually returns to unchecked (`value` is set `true` momentarily by `setValue`, then `handleTerritoryCheck`'s subscription removes the id and Angular re-evaluates `[ngModel]='hasAlreadyBeenSelected(territory.id)'` back to `false` on the next check cycle)
- **Expected persistence:** N/A; `selectedTerritoriesModel` never included this id in the final submitted set for this interaction
- **Edge cases:** the id is added to `selectedTerritoriesModel` **before** the dialog opens (`handleTerritoryCheck` mutates the Set synchronously, then conditionally opens the dialog) — a test asserting on the Set's transient state (not exposed to Playwright anyway) would see a false positive if it raced the async `.closed` subscription
- **Priority:** P1 · **Gaps:** no `data-testid` on the confirm dialog's `Cancelar` button

#### UC-ASSIGN-11 — Selections persist across city switches (invisibly)

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline
- **Steps:** 1. select city `São Paulo`, tick `Rua das Acácias, 45 - Pinheiros` → 2. switch city to `Osasco`, tick `Av. dos Autonomistas, 1200 - Centro` → 3. switch back to `São Paulo`
- **Expected UI:** after step 3, `Rua das Acácias, 45 - Pinheiros` renders **still ticked** (`hasAlreadyBeenSelected` checks `selectedTerritoriesModel`, which was never cleared by `handleSelectedCityChange`); the submit FAB stays enabled throughout since the Set always has at least one entry
- **Expected persistence:** N/A until submit; if submitted at this point, both territory ids end up in a single designation's `territories[]` (see UC-ASSIGN-16) even though they were never simultaneously visible on screen
- **Edge cases:** this is a deliberate cross-city accumulation feature, not a bug — the dock counter badge (UC-ASSIGN-12) keeps showing the accumulated count while the user is viewing an unrelated city, and the submit button stays enabled throughout since the Set always has at least one entry
- **Priority:** P0 · **Gaps:** none

#### UC-ASSIGN-12 — Dock counter counts the selected territories across city switches

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline
- **Steps:** 1. open `/territories/assign` → 2. tick `Rua das Acácias, 45 - Pinheiros` → 3. switch city to `Osasco` and tick `Av. dos Autonomistas, 1200 - Centro` → 4. submit
- **Expected UI:** the dock renders a circular counter badge (`data-testid="assign-dock-selected-badge"`) and label (`data-testid="assign-dock-selected-text"`) bound to `selectedCount = state.selectedCount()`: reads `0` (`0 selecionado`) initially, `1` (`1 selecionado`) after step 2, `2` (`2 selecionados`) after step 3 (cross-city accumulation per UC-ASSIGN-11 is visible), and resets to `0` after submit removes the submitted ids from the selection; the submit button is enabled whenever count > 0
- **Expected persistence:** after step 4, one new designation holds both territories (UC-ASSIGN-15/16); `db.getCollectionDocs(db.collections.designations)` grows by exactly 1
- **Edge cases:** the badge highlights green when `count > 0` and dims when `0`; it is an app dock affordance carrying pt-BR copy (`0` and `1 selecionado` vs `N selecionados`); a failed submission keeps the count (and ticks) since the selection is only cleared on success (UC-ASSIGN-21)
- **Priority:** P0 · **Gaps:** none

### Expiry derivation

#### UC-ASSIGN-13 — `expiresAt` is `createdAt` plus `designationAccessExpiryDays` days, in raw milliseconds

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline (`congregation.settings.designationAccessExpiryDays === 7`)
- **Steps:** 1. tick `Rua das Acácias, 45 - Pinheiros` → 2. submit at a known time `T`
- **Expected UI:** the expiry date/time is **never shown** anywhere on this screen — no label, no preview, no confirmation copy states when the designation will expire
- **Expected persistence:** `TerritoryBO.createDesignationForTerritories` computes
  `new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)` — a pure millisecond addition with **no**
  truncation of time-of-day (unlike a "midnight of day N" calculation). Assert
  `db.getDoc(db.collections.designations, newId).expiresAt` (read via `db.getDocSnapshot` to inspect the raw `Timestamp`) equals `T + 7 * 86_400_000` ms, **not** midnight of the 7th day; a small tolerance (a few seconds) is needed for the time elapsed between `Date.now()` inside the app and the test's own clock read
- **Edge cases:** because the arithmetic runs at submit time, two designations submitted seconds apart from the same congregation get `expiresAt` values that differ by exactly that many seconds, not aligned to any day boundary
- **Priority:** P0 · **Gaps:** none for the assertion itself; needs a small time tolerance in the test

#### UC-ASSIGN-14 — Missing congregation settings fall back to the environment default, still never surfaced

- **Actor:** Admin (harness extension needed — new congregation)
- **Route:** `/territories/assign`
- **Preconditions (seed):** a congregation whose `settings` object omits `designationAccessExpiryDays` (if the seed type requires the field, simulate by writing the congregation doc directly via `db.firestore` without it) plus 1 territory and an admin user
- **Steps:** 1. sign in as that admin → 2. tick the territory → 3. submit
- **Expected UI:** identical to UC-ASSIGN-13 — no expiry is shown before or after submission
- **Expected persistence:** `CongregationSettingsBO.getSettingOrDefault('designationAccessExpiryDays')` falls back to `environment.congregationSettingsDefaultValues.designationAccessExpiryDays` (**45**, `src/environments/environment.ts`) whenever `settings?.designationAccessExpiryDays` is nullish; assert the new designation's `expiresAt` is `createdAt + 45 days`, not `7`
- **Edge cases:** this fallback is a **client-side** default only — the value is never written back to the congregation doc, so every subsequent designation for that congregation re-derives it the same way until an admin explicitly sets it via `/configuration`
- **Priority:** P2 · **Gaps:** same harness extension as UC-ASSIGN-03; the seed factory `buildCongregation` always fills `settings` with concrete numbers, so this scenario needs a raw Admin-SDK write, not `seed.factories.buildCongregation`

### Designation creation and persistence

#### UC-ASSIGN-15 — Submitting creates one `designations` doc with the expected top-level fields

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline, city `São Paulo`
- **Steps:** 1. tick `Rua das Acácias, 45 - Pinheiros` and `Rua Harmonia, 300 - Vila Madalena` → 2. submit
- **Expected UI:** the FAB shows its loading spinner (`[loading]='isCreatingAssignment'`) and is `disabled` for the duration of the write (a re-entrancy guard in `handleTerritoryFormSubmit` plus the disabled binding prevent a double-click from creating duplicate designations), then a new browser window/navigation opens for the WhatsApp share link (see UC-ASSIGN-19) — there is **no success toast** anywhere in this flow (contrast with `/territories`' CSV export, see [`territories-management.md#UC-TERR-34`](./territories-management.md))
- **Expected persistence:** a new `designations/{id}` doc exists with `congregationId === seed.ids.congregation`, `createdBy === seed.ids.adminUser`, `createdAt` ≈ submit time, `expiresAt` per UC-ASSIGN-13, and `settings.shouldDesignationBlockAfterExpired === true` (copied from `congregation.settings.shouldDesignationBlockAfterExpired` at creation time, per the default baseline) — assert via `db.queryWhere(db.collections.designations, 'congregationId', '==', seed.ids.congregation)` filtered to the new id (not `seed-designation`)
- **Edge cases:** the doc's own `id` field is also written **inside** the document body (`setDoc(newDesignationDocRef, { ...designation, id: newDesignationDocRef.id })`), mirroring the territory/user write pattern documented in [`data-model.md`](../domain/data-model.md)
- **Priority:** P0 · **Gaps:** none

#### UC-ASSIGN-16 — Embedded `territories[]` is a frozen snapshot: every entry is `status: 'PENDING'`, `recentHistory` stripped, `history` present but capped

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline (`seed-territory-1` has 2 `history` subcollection docs)
- **Steps:** 1. tick `Rua das Acácias, 45 - Pinheiros` → 2. submit
- **Expected UI:** N/A beyond UC-ASSIGN-15
- **Expected persistence:** the new designation's `territories` array has exactly one entry whose shape is
  `Omit<Territory,'recentHistory'> & { status, history }`: `status === 'PENDING'`; the key `recentHistory`
  is absent (`delete t['recentHistory']` in `TerritoryBO`); `history` is present and equals the territory's **full** `history` subcollection **read via `getAllInIds`** (both seeded visits), then `.slice(-5)` — for this seed that is both 2 visits, unchanged. Assert
  `db.getDoc(db.collections.designations, newId).territories[0]` has `address === 'Rua das Acácias, 45 - Pinheiros'`,
  `status === 'PENDING'`, `history.length === 2`, and no `recentHistory` key
- **Edge cases:** `⚠ suspected defect` — `getAllInIds` builds `history` from an **unordered** `getDocs` call (no `orderBy('date')`), and `TerritoryBO` slices the **last 5 of that arbitrary order** (`t?.history?.slice(-5)`), not the 5 most recent by date. A territory with more than 5 visit docs can therefore embed a `history`
  array that omits its true most-recent visits; contrast with `TerritoryRepository.update()`'s
  `recentHistory`, which explicitly sorts by date before slicing (see
  [`data-model.md §4.1`](../domain/data-model.md#41-dual-history-subcollection-vs-recenthistory-vs-lastvisit)). A test proving this must seed **6+** `history` docs with distinct dates and assert the embedded `history`
  is **not guaranteed** to be the 5 newest
- **Priority:** P1 · **Gaps:** `⚠ suspected defect`, consolidate under Testability gaps below

#### UC-ASSIGN-17 — Two designations from overlapping territory sets persist independently

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline
- **Steps:** 1. tick `Rua das Acácias, 45 - Pinheiros` (`seed-territory-1`) and `Rua Harmonia, 300 - Vila Madalena` (`seed-territory-3`) → 2. submit, capture id `D1` from the share link → 3. click `Encerrar` (Stop button) and confirm in dialog to close the active session → 4. tick `Rua das Acácias, 45 - Pinheiros` and `Av. dos Autonomistas, 1200 - Centro` (`seed-territory-2`) → 5. submit, capture id `D2`
- **Expected UI:** each submission independently opens its own share link/dialog; nothing on screen indicates `seed-territory-1` is already "in flight" on another designation once the previous cycle is closed. Note the session mechanics: after step 2's submit succeeds, `assignedDesignations` in `AssignTerritoriesStateService` holds the submitted ids under `D1` and their checkboxes render checked-and-**disabled** within that active cycle (UC-ASSIGN-27). Stopping the session in step 3 (UC-ASSIGN-29) closes the header cycle (`status: 'DONE'`), clearing active assigned state so `seed-territory-1` becomes tickable again in the new cycle for D2
- **Expected persistence:** `db.getDoc(db.collections.designations, D1).territories` contains `seed-territory-1` and `seed-territory-3`, both `status: 'PENDING'`; `db.getDoc(db.collections.designations, D2).territories` contains `seed-territory-1` and `seed-territory-2`, both `status: 'PENDING'` — the two docs are entirely independent rows; `db.getCollectionDocs(db.collections.designations)` has grown by 2 (from the 1 baseline doc to 3)
- **Edge cases:** mutating `D1.territories[0].status` to `'DONE'` (simulating a completed visit on `/work/:id`) must **not** change `D2.territories[0].status`, since each is an independently-written snapshot, not a shared reference
- **Priority:** P0 · **Gaps:** none

#### UC-ASSIGN-18 — Firestore `in`-query limits: internal batching at 10, the raw 30-item cap is a real but currently unreached boundary

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** a congregation with **35** territories in one city (harness note: `seed.write` accepts an array, so this can be built with 35 `buildTerritory({ congregationId, city })` calls without a new harness feature)
- **Steps:** 1. open `/territories/assign`, select that city → 2. tick all 35 checkboxes → 3. submit
- **Expected UI:** submission still succeeds; the loading spinner may be visibly longer since `batchGetTerritoriesInIds` issues **4** sequential `getAllInIds` calls of 10+10+10+5 ids (`BATCH_SIZE = 10` in `TerritoryBO`, joined with `forkJoin`) rather than 1–2 calls of up to 30
- **Expected persistence:** the resulting designation's `territories` array has length `35`; no query in this flow ever sends more than 10 ids to Firestore's `where(documentId(),'in',ids)`, so the **true** Firestore cap of 30 (documented in [`data-model.md §4.7`](../domain/data-model.md#47-firestore-query-limits-worth-testing)) is never actually exercised by this code path — it is only a real risk for `getAllByCongregationAndCities`'s `where('city','in',cities)`, which has **no** batching at all. That second call is only ever invoked by this screen with a **single-element** array (`[city]`), so a congregation would need **more than 30 cities** in `congregation.cities` before this screen could hit the real Firestore error, which is an **untested boundary** — no seed today builds a congregation with >30 cities
- **Edge cases:** `batchGetTerritoriesInIds`'s doc-comment says "Firebase that only allow 10 Firebase Query 'IN'", which is factually wrong (Firestore's real cap is 30) — the code is unnecessarily conservative but not broken; do not "fix" the assertion to expect batches of 30
- **Priority:** P2 · **Gaps:** `⚠ suspected defect` (misleading comment, not a functional bug); the >30-cities scenario is flagged as an untested boundary, not automated here

### The generated share link

#### UC-ASSIGN-19 — Share link composition and delivery: `location.origin` (not `environment.baseUrl`) wrapped in a WhatsApp deep link

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline
- **Steps:** 1. tick `Rua das Acácias, 45 - Pinheiros` → 2. submit → 3. capture the resulting popup/navigation
- **Expected UI:** on successful creation, `shareDesignation(designationId)` builds
  `` `${location.origin}/${FeatureRoutesEnum.WORK}/${designationId}` `` (i.e. `http://localhost:4200/work/{id}`
  in the Playwright environment), wraps it as `` `whatsapp://send?text=` + builtUrl `` via
  `createSendWhatsAppLink`, then either navigates the current tab (`window.location.href = builtUrl` when
  `isMobileDevice()`, a `navigator.userAgent` regex test) or calls `window.open(builtUrl)` on desktop
- **Expected persistence:** `db.getDoc(db.collections.designations, newId).id === newId`, matching the
  `{id}` segment captured from the URL
- **Edge cases:** `⚠ suspected defect` — every other share link in this app (`invite-create-dialog.component.ts`)
  is built from `environment.baseUrl` (`NX_APP_BASE_URL`); this screen instead uses the browser's own
  `location.origin`, which happens to coincide with `environment.baseUrl` in the emulator/dev setup but is a behavioural inconsistency worth locking in as-is: assert the link contains `location.origin`, do **not**
  assert it contains `environment.baseUrl` unless the test also proves the two strings are equal in that environment. **Playwright technique:** desktop path — `const popupPromise = page.waitForEvent('popup'); await submit(); const popup = await popupPromise; expect(popup.url()).toContain('whatsapp://send?text=')` (a
  `whatsapp://` scheme `window.open` typically fails navigation in a headless browser but Playwright still surfaces it as a `popup` event with that attempted URL); the `text=` query parameter is the URL-encoded `${location.origin}/work/{id}`, decode it to extract `{id}` for a persistence assertion
- **Priority:** P0 · **Gaps:** `⚠ suspected defect` (base-URL inconsistency); confirm in a real (non-emulator) deploy whether `location.origin` and `environment.baseUrl` ever actually diverge

#### UC-ASSIGN-20 — ⚠ suspected gap: there is no clipboard/copy affordance on this screen

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline
- **Steps:** 1. tick a territory → 2. submit → 3. inspect every element rendered during/after the share flow for a "copy link" button
- **Expected UI:** none exists — a repository-wide search for `navigator.clipboard` and `clipboard` returns **zero** matches anywhere under `apps/ministry-maps/src`. The **only** sharing mechanism is the WhatsApp deep link of UC-ASSIGN-19; there is no separate "copy to clipboard" button, icon, or toast confirming a copy action
- **Expected persistence:** N/A (UI-only observation)
- **Edge cases:** a test author expecting `navigator.clipboard.writeText` (a common pattern in similar apps)
  must not write that assertion here — it would test a feature that does not exist. If a future PR adds a copy button, this entry must be rewritten and a `page.context().grantPermissions(['clipboard-read',
'clipboard-write'])` step added before reading `navigator.clipboard.readText()`
- **Priority:** P2 · **Gaps:** documents the current absence; no automatable clipboard flow exists today

#### UC-ASSIGN-25 — Expanding an already-assigned territory and tapping Reenviar re-triggers the share for its designation

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline
- **Steps:** 1. tick `Rua das Acácias, 45 - Pinheiros` and `Rua Harmonia, 300 - Vila Madalena` → 2. submit, capture designation id `D1` from the share link (UC-ASSIGN-19) → 3. tap `assign-territory-expand` on the now checked-and-disabled row for `Rua das Acácias, 45 - Pinheiros` → 4. tap `Reenviar` (`assign-territory-resend`)
- **Expected UI:** after step 2 the submitted rows render checked-and-disabled (`input[type="checkbox"]` natively `disabled`, `cursor: default`, no tooltip `title`). Tapping the row body (title, icon, note text) does **not** re-share and does **not** change the checked state. Expanded details show a `Reenviar` button row (`assign-territory-resend`, `paper-plane-2` icon — same icon as the `Reenviar` button on `territories/designations` cards — label `Reenviar`, right chevron, `territory-details__row` styling) after `Histórico de visitas`, driven by `TerritoryDetailsComponent`'s `canResend` input (`[canResend]="disabled()"` from `TerritoryCheckboxComponent`, so it only renders on already-assigned rows). Clicking it emits `TerritoryDetailsComponent.resendRequested` → `TerritoryCheckboxComponent.resendRequested` → `AssignTerritoriesPageComponent.handleResendDesignation(territoryId)`, which looks up the designation id via `designationIdForTerritory` (`state.assignedTerritoryIndex()`) to call `shareDesignation(D1)` again — producing the same `whatsapp://send?text={location.origin}/work/D1` link and delivery path (desktop `window.open` / mobile `location.href`) as the original submission. The row stays checked-and-disabled afterwards
- **Expected persistence:** none — re-sharing never writes; `db.getCollectionDocs(db.collections.designations)` is unchanged and `D1` is untouched
- **Edge cases:** unassigned rows never render `Reenviar` (`canResend` is false); `Reenviar` never opens the assignment-confirmation dialog (`findImportantAlert`) — that flow belongs to _ticking_ an enabled checkbox (UC-ASSIGN-07/08); native disabled `<input>` prevents `<label>` activation from toggling assigned rows, while the pencil button, `<textarea>` and `Histórico de visitas` button keep only their own action (UC-ASSIGN-26); session assignments survive full reload through the hydrated session stream (UC-ASSIGN-27), and after the session is stopped rows become selectable again
- **Priority:** P0 · **Gaps:** none

#### UC-ASSIGN-26 — Assigned-row affordances: Maps and the history row keep their behavior; assigned icon is dimmed

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline (every seeded territory carries a `mapsLink` and visit history)
- **Steps:** 1. tick `Rua das Acácias, 45 - Pinheiros` → 2. submit → 3. click the assigned row's Maps button → 4. click the assigned row's chevron, then its `Histórico de visitas` row → 5. switch to dark mode (`emulateMedia({ colorScheme: 'dark' })` under the `system` preference)
- **Expected UI:** the row's affordances are unaffected by the disabled state — Maps still opens the Google Maps link (a `window.open` to the maps URL on Chromium), the expanded `Histórico de visitas` row still opens the `Histórico de Visitas` dialog (`history-dialog` testid) — and **neither triggers a WhatsApp share** (Maps and `Histórico de visitas` are their own `<button>`s; assigned rows no longer share on row-body tap). In dark mode the assigned row's territory icon renders at the disabled tone (`--kui-color-text-disabled`, computed `rgba(255, 255, 255, 0.38)`) while selectable rows keep full contrast (`--kui-color-text`, `rgba(255, 255, 255, 0.87)`); the same semantic token dims it proportionally in light mode (`rgba(0, 0, 0, 0.38)`), matching the row's already-dim description text
- **Expected persistence:** N/A (no writes in this flow); `designations` unchanged beyond the one created in step 2
- **Edge cases:** the tone is applied via `.territory-checkbox--disabled .territory-checkbox__icon` in `territory-checkbox.component.scss`, not a dark-mode-only override — both themes consume the semantic token
- **Priority:** P1 · **Gaps:** none

#### UC-ASSIGN-21 — ⚠ residual gap: on a failed creation the ticks remain selectable (no optimistic marking), but no error is shown

- **Actor:** Admin (harness extension needed — see below)
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline, plus a way to force `TerritoryBO.createDesignationForTerritories` to error (e.g. temporarily revoke Firestore write access for `designations` in the emulator's rules; if not automatable today the behaviour is pinned by unit tests — see below)
- **Steps:** 1. tick `Rua das Acácias, 45 - Pinheiros` → 2. submit while the write is forced to fail
- **Expected UI:** `handleTerritoryFormSubmit` leaves `selectedTerritoriesModel` untouched until the creation resolves and populates `assignedDesignations` only inside the success `subscribe` (the designation id — the map's key — only exists after the write). On failure the checkbox therefore **stays ticked and selectable**, the FAB stays enabled with its badge still reading `1`, and `shareDesignation` is never called (`TerritoryBO`'s `catchError` swallows the error and returns `EMPTY`, so nothing user-visible happens — the only trace is a `loggerService.error` call); the `finalize` still stops the FAB spinner. The admin can simply resubmit once the cause is fixed
- **Expected persistence:** `db.getCollectionDocs(db.collections.designations)` is unchanged (no new doc) — matching the DOM, which no longer claims anything is assigned
- **Edge cases:** this entry used to document the ⚠ defect "optimistic 'already assigned' marking survives a failed, silently-swallowed creation error" — the designation-map refactor resolved the marking (a failed create can no longer render rows checked-and-disabled), and the unit suite pins the rollback semantics (`assign-territories-page.component.spec.ts`); what **remains** is the silent failure (no error toast/dialog anywhere on this screen)
- **Priority:** P1 · **Gaps:** `⚠ residual gap` (silent failure surface); automating the e2e failure trigger still needs a harness hook (HX-4)

### Resumable sessions (`designations_header`)

Session/cart state lives in `AssignTerritoriesStateService` (`providedIn: 'root'`): the active
`designations_header` cycle (streamed in real time from Firestore on page open, updated on submit) and the
unsubmitted selection cart (in-memory, survives route navigation but not a reload — the reload instead
re-streams from the persisted header). Real-time collaboration: multiple assigners working concurrently
receive live updates as designations are created or closed. The page features a unified bottom dock
(`kingdom-apps-assign-territories-dock`, `data-testid="assign-dock"`) showing the selected cart count, the
assigned-territory count for the active session, a Stop button (`Encerrar`, `data-testid="assign-dock-stop-button"`)
that closes the header manually, and a Submit button (`Enviar`, `data-testid="assign-dock-submit-button"`). The
daily cron (`closeDesignationsHeaders`, 12:00 `America/Sao_Paulo`) closes every `IN_PROGRESS` header regardless of
age. Model details in [`../domain/data-model.md §2.7 / §4.9`](../domain/data-model.md).

Dock state copy (pt-BR, verbatim):

- Selected badge (`data-testid="assign-dock-selected-badge"`): circular counter with active green highlight when >0.
- Selected label (`data-testid="assign-dock-selected-text"`): `Selecionado` (when count <= 1, including 0) vs `Selecionados` (when count > 1), avoiding number repetition alongside the circular badge.
- Assigned label (`data-testid="assign-dock-assigned-text"`): when active session, `{N} já designado(s)` with singular `1 já designado` vs plural `N já designados`; when no active session, `Nenhuma designação em andamento`.
- Stop button (`data-testid="assign-dock-stop-button"`): labelled `Encerrar`, media stop square icon (`media-control-50`); enabled when `hasActiveSession()` is true, disabled when false or when stopping.
- Submit button (`data-testid="assign-dock-submit-button"`): labelled `Enviar`, paper-plane icon (`paper-plane-2`); enabled when `selectedCount() > 0`, disabled when 0 or when creating.

#### UC-ASSIGN-27 — Resume after reload/navigation

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline + an `IN_PROGRESS` `designations_header` for
  `seed-congregation` (`buildDesignationsHeader({ congregationId: seed.ids.congregation })`) + designations
  carrying `designationHeaderId` pointing at it, embedding seeded territories
- **Steps:** 1. sign in as admin → 2. open `/territories/assign`
- **Expected UI:** the bottom dock reflects the active session with the assigned-territory count
  (`data-testid="assign-dock-assigned-text"`: `N já designados`) and enables the Stop button (`Encerrar`);
  the previously assigned territories render checked-and-disabled, and expanding one and tapping `Reenviar` re-shares that
  designation's WhatsApp link (same path as UC-ASSIGN-25, resolved through the hydrated `state.assignedTerritoryIndex()` map)
- **Expected persistence:** no writes — resume is read-only (streamed live from Firestore); `designations_header` still `IN_PROGRESS`
- **Edge cases:** with no `IN_PROGRESS` header the dock displays `Nenhuma designação em andamento`, the Stop button is disabled,
  and every checkbox is tickable; the live stream detaches on navigation away (`takeUntilDestroyed`) to avoid background reads
- **Priority:** P0 · **Gaps:** none

#### UC-ASSIGN-28 — Multi-submission cycle attaches to the same header

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline, no open header
- **Steps:** 1. tick a territory → 2. submit via dock `Enviar` (captures `D1`) → 3. tick another territory → 4. submit via dock `Enviar` (captures `D2`)
- **Expected UI:** each submission opens its own share link; the dock reflects the growing assigned count
  after each submission (`1 já designado`, then `2 já designados`) and the Stop button becomes enabled
- **Expected persistence:** exactly **one** `designations_header` doc exists, `IN_PROGRESS`, `createdBy ===
seed.ids.adminUser`; both `D1.designationHeaderId` and `D2.designationHeaderId` equal that header id — no
  redundant headers are created
- **Edge cases:** the header is created lazily by the **first** designation of a cycle; subsequent
  submissions reuse the in-memory header (no extra read). Known accepted ceiling (plan §4.2): if the cron
  closes the header while the page stays open, the next submission still stamps the closed header's id
- **Priority:** P0 · **Gaps:** none

#### UC-ASSIGN-29 — Manual Stop closes the header

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** an active session (as UC-ASSIGN-27, or after a submission per UC-ASSIGN-28)
- **Steps:** 1. click `Encerrar` (`assign-dock-stop-button`) → 2. confirm in the dialog
  (`Confirmar`) → 3. tick a territory → 4. submit
- **Expected UI:** the Stop button opens a `ConfirmDialogComponent` titled `Encerrar designações?` with body
  HTML informing that already assigned territories stay available for publishers to work (`<p>Isso encerra a sessão atual de designação. Os territórios já designados continuam disponíveis para os publicadores trabalharem normalmente.</p>`) and a caption note noting automatic closure at midnight (`<p class="mt-4 t-caption"><strong>Nota:</strong> As sessões de designação são encerradas automaticamente todos os dias à meia-noite.</p>`); on
  confirmation the header closes, the Stop button becomes disabled, the dock displays `Nenhuma designação em andamento`,
  all rows become tickable again (post-stop UI matches post-reload UI), and a success toast reads
  `Designações em andamento encerradas com sucesso.`; the step-4 submission opens a **fresh** header (dock assigned text reflects count 1)
- **Expected persistence:** the old header doc reads `status: 'DONE'`, `closedBy: 'USER'`, `closedAt ≈ now`;
  a **new** `IN_PROGRESS` header doc exists after step 4 and the new designation points at it
- **Edge cases:** cancelling the dialog (`Cancelar`) leaves the session untouched; Stop is available to
  anyone who can open the page (no extra role gating) and is disabled when no session is active
- **Priority:** P0 · **Gaps:** none

#### UC-ASSIGN-30 — Selection cart survives navigation, prunes foreign assignments

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline + an `IN_PROGRESS` header for `seed-congregation` whose
  designations (seeded directly, simulating another assigner) embed `seed-territory-1`
- **Steps:** 1. sign in as admin, tick `seed-territory-1` and `seed-territory-3` **before** opening
  `/territories/assign` is impossible — instead: 1. open `/territories/assign` (empty cart, no open header
  in this variant) and tick both → 2. navigate away and back (or another user assigns `seed-territory-1`
  into a new header, then this user reloads) → 3. reopen `/territories/assign`
- **Expected UI:** the cart is in-memory per navigation-surviving state service, so route navigation keeps
  the ticks; on `loadSession` any cart territory that is now assigned inside the active header is pruned
  (guards double-selection when another user assigned it meanwhile) — `seed-territory-1`'s row renders
  checked-and-disabled, `seed-territory-3` stays ticked in the cart
- **Expected persistence:** no writes by the pruning itself; submitting afterwards creates a designation
  containing only the still-unassigned cart territories
- **Edge cases:** the cart never survives a **reload** (only the header does); the pruning only runs when a
  session loads
- **Priority:** P1 · **Gaps:** none

#### UC-ASSIGN-31 (optional) — Cron close via the Functions emulator

- **Actor:** System (scheduled function)
- **Route:** N/A
- **Preconditions (seed):** one or more `IN_PROGRESS` headers across congregations; Functions + Firestore
  emulators running
- **Steps:** 1. `POST http://127.0.0.1:5001/du-ministry-maps/us-central1/closeDesignationsHeaders-0` with
  an empty JSON body (the Functions emulator's trigger-key route for the scheduled function — note the
  `-0` suffix; the plain function name 404s)
- **Expected UI:** N/A (background function)
- **Expected persistence:** **every** `IN_PROGRESS` header flips to `status: 'DONE'`, `closedBy: 'CRON'`,
  `closedAt` set, regardless of age; already-`DONE` headers are untouched. A page that was already open
  keeps its banner until the next `loadSession` (documented read-budget ceiling). Idempotent:
  re-invoking finds nothing to close
- **Edge cases:** do **not** use the Pub/Sub emulator route for this: on firebase-tools 14.x the topic
  `firebase-schedule-closeDesignationsHeaders` is registered, but v2 scheduled triggers have signature
  `http`, so topic publishes are acked without executing (verified against 14.27.0 — see
  [`../../../../ARCHITECTURE.md`](../../../../ARCHITECTURE.md))
- **Priority:** P2 · **Gaps:** optional; verified manually 2026-09-03, no automated spec yet

#### UC-ASSIGN-32 — Registers each created designation in the progress summary

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline, no open header
- **Steps:** submit one territory, then submit a territory from another city in the same session
- **Expected UI:** Both designation shares open normally.
- **Expected persistence:** One `progress/summary` doc contains both designation keys, the header and congregation ids, and its TTL date.
- **Priority:** P0 · **Coverage:** `territories-assign.spec.ts`

### Access control

#### UC-ASSIGN-22 — Authorised roles reach `/territories/assign`; `APP_ADMIN` bypasses the role list

- **Actor:** Admin
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline
- **Steps:** 1. sign in as admin → 2. `page.goto('/territories/assign')`
- **Expected UI:** page renders normally (per UC-ASSIGN-01); the same guard also allows `ELDER`, `ORGANIZER`,
  `SUPERINTENDENT` and `APP_ADMIN` (harness extensions needed for those identities, see below)
- **Expected persistence:** `db.getDoc(db.collections.users, seed.ids.adminUser).role === 'ADMIN'`
- **Edge cases:** the guard is declared once, on the **parent** `/territories` route as `canActivateChild`, not per-child — so `/territories`, `/territories/assign` and `/territories/statistics` always share exactly the same role list (`TERRITORY_ALLOWED_ROLES`); there is no way to grant access to one child without the others
- **Priority:** P0 · **Gaps:** `signInAs('elder' | 'organizer' | 'superintendent' | 'app_admin')` harness extension needed for the non-admin roles

#### UC-ASSIGN-23 — Signed-in publisher is redirected to `/welcome`

- **Actor:** Publisher
- **Route:** `/territories/assign`
- **Preconditions (seed):** default baseline
- **Steps:** 1. sign in as publisher → 2. `page.goto('/territories/assign')`
- **Expected UI:** `page` URL becomes `/welcome`; heading `Bem-Vindo {{ firstName }}!` renders instead
- **Expected persistence:** N/A (guard redirect, no Firestore write); assert
  `db.getCollectionDocs(db.collections.designations)` is unchanged
- **Edge cases:** this redirect applies uniformly to `/territories`, `/territories/assign` and
  `/territories/statistics` — do not special-case the assign route
- **Priority:** P0 · **Gaps:** none

#### UC-ASSIGN-24 — Anonymous access redirects to `/login`

- **Actor:** Anonymous
- **Route:** `/territories/assign`
- **Preconditions (seed):** none required beyond the default baseline
- **Steps:** 1. `page.goto('/territories/assign')` without signing in
- **Expected UI:** `page` URL becomes `/login`
- **Expected persistence:** N/A (auth guard, no Firestore write); assert
  `db.getCollectionDocs(db.collections.designations)` still equals the untouched baseline (1 doc,
  `seed-designation`) to prove no side effect occurred
- **Edge cases:** an anonymous visitor hitting `/work/:id` instead is **not** redirected at all (that route has no guard) — do not conflate the two
- **Priority:** P0 · **Gaps:** none

### Row details

#### UC-ASSIGN-22 — The chevron expands the Personal Note and, when there are visits, the visit history of a territory

- **Actor:** any role that reaches the page
- **Route:** `/territories/assign`
- **Preconditions:** none; Personal Notes are read from the device notebook only once a row is first expanded
- **Steps:** 1. open `/territories/assign` → 2. click `assign-territory-expand` on a row
- **Expected UI:** every row carries the chevron (`title="Mostrar detalhes"`, `title="Ocultar detalhes"` while expanded). Expanded, the row always shows the Personal Note (`assign-territory-note`) with its edit button — or the placeholder `Adicione uma nota pessoal sobre este território.` when empty — and saved multi-line notes keep line breaks, truncate at 4 lines with ellipsis and expose full text via `title` — and, only when `recentHistory` is non-empty, the `Histórico de visitas` row (`assign-territory-history`), which opens the visit history dialog
- **Expected persistence:** none; expanding a row or reading a note sends nothing to the server. The Personal Note component (`TerritoryPersonalNoteComponent`) is rendered inside `@defer (when expanded(); prefetch on idle)` in `TerritoryDetailsComponent`, so `TerritoryNotesBO` (and its notebook localStorage read) is not instantiated until the first row is expanded
- **Edge cases:** expanding via the chevron never selects the territory; a territory with visits and no note shows the placeholder plus `Histórico de visitas`. Once expanded, tapping read-only note text or placeholder toggles selection via native `<label>` activation on an unassigned row, while on an assigned row the natively `disabled` checkbox stays checked and nothing is shared; the pencil button, `<textarea>` and `Histórico de visitas` button keep only their own action, and `Reenviar` (only present on assigned rows) re-shares its designation
- **Priority:** P1 · **Gaps:** none

#### UC-ASSIGN-33 — The edit button turns the Personal Note into a textarea saved on the device

- **Actor:** any role that reaches the page
- **Route:** `/territories/assign`
- **Preconditions:** an expanded row (any row — the chevron is always present)
- **Steps:** 1. click `assign-territory-note-edit` → 2. type in `assign-territory-note-input`
- **Expected UI:** the note text or placeholder becomes a textarea that takes the focus and grows with the text up to three lines, then scrolls; the button `title` switches from `Editar nota` to `Concluir edição`, and clicking it again shows the text or placeholder; collapsing the row leaves the editor
- **Expected persistence:** one second after the last keystroke the note is saved through `TerritoryNotesBO`, on the device only; clearing the text removes the note
- **Edge cases:** the editor stays open while the note is empty; leaving edit mode with an empty note shows the placeholder and keeps the chevron; a failed save shows `Não foi possível salvar a nota neste aparelho.`
- **Priority:** P1 · **Gaps:** none

## Testability gaps (summary)

- **`data-testid` coverage is partial.** The screen carries the `assign-*` testids (heading, city select, territory list, checkbox rows, resume banner `assign-resume-banner`, stop button `assign-stop-button`) plus the FAB badge's `fab-badge` (from `FloatingActionButtonComponent`); the search input and the sort/filter dialog toggles still have none and rely on rendered pt-BR text / inner-element selectors.
- ~~**No selected-count UI** (UC-ASSIGN-12)~~ — **resolved**: the FAB's `fab-badge` renders `selectedTerritoriesModel.size` (hidden at `0`).
- **No success or error toast** anywhere in the create-and-share flow (UC-ASSIGN-15, UC-ASSIGN-21) — success is only inferable from the share-link popup/navigation, and failure is invisible to the user entirely.
- **No clipboard/copy affordance** exists (UC-ASSIGN-20) — only a WhatsApp deep link (`whatsapp://send?text=`).
- **Harness extensions needed:** a second congregation + non-default admin identity for the zero-territory and zero-cities edge cases (UC-ASSIGN-03, UC-ASSIGN-04, UC-ASSIGN-14); `signInAs` support for `ELDER`,
  `ORGANIZER`, `SUPERINTENDENT`, `APP_ADMIN` (UC-ASSIGN-22); a way to force a Firestore write failure to automate UC-ASSIGN-21 in e2e (its rollback semantics are unit-tested meanwhile).
- **Untested boundary:** congregations with more than 30 cities would make `getAllByCongregationAndCities`'s
  `where('city','in',cities)` exceed Firestore's real cap (UC-ASSIGN-18) — not reproduced by any seed today.
- **Documented current-behaviour-vs-defect items** (see the corresponding entry for the assertion to make today): ~~UC-ASSIGN-04 (empty-`cities` ternary bug, shared with `UC-TERR-04`)~~ — **resolved** (falls back to `ALL_OPTION`), UC-ASSIGN-16 (embedded
  `history` sliced from an unordered read, not the true 5 most recent), UC-ASSIGN-18 (batching comment cites the wrong Firestore limit), UC-ASSIGN-19 (share link uses `location.origin`, not `environment.baseUrl`). ~~UC-ASSIGN-21 (optimistic "already assigned" marking survives a failed, silently-swallowed creation error)~~ — **resolved**: assignment is marked only on successful creation; the silent-failure surface remains documented above.

## Sources

- `apps/ministry-maps/src/app/features/territory/pages/assign-territories-page/assign-territories-page.component.ts`
- `apps/ministry-maps/src/app/features/territory/pages/assign-territories-page/assign-territories-page.component.html`
- `apps/ministry-maps/src/app/features/territory/components/territory-checkbox/territory-checkbox.component.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-details/territory-details.component.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-personal-note/territory-personal-note.component.ts`
- `apps/ministry-maps/src/app/features/territory/bo/territory/territory.bo.ts`
- `apps/ministry-maps/src/app/features/territory/bo/designations-header/designations-header.bo.ts`
- `apps/ministry-maps/src/app/features/territory/state/assign-territories.state.service.ts`
- `libs/common-ui/src/lib/components/floating-action-btn/floating-action-button.component.ts` (FAB badge)
- `apps/ministry-maps/src/app/features/territory/bo/territory-alerts/territory-alerts.bo.ts`
- `apps/ministry-maps/src/app/features/territory/territory-routes.module.ts`
- `apps/ministry-maps/src/app/repositories/firebase/firebase-designation-datasource.service.ts`
- `apps/ministry-maps/src/app/repositories/firebase/firebase-territory-datasource.service.ts`
- `apps/ministry-maps/src/app/repositories/territories.repository.ts`, `designation.repository.ts`
- `apps/ministry-maps/src/app/core/features/congregation-settings/bo/congregation-settings.bo.ts`
- `apps/ministry-maps/src/app/shared/utils/share-utils.ts`, `open-google-maps.ts`, `user-agent.ts`,
  `territories-filter-pipe.ts`
- `apps/ministry-maps/src/app/shared/components/dialogs/history-dialog/history-dialog.component.ts`
- `apps/ministry-maps/src/app/features/territory/config/territory-filter.config.ts`
- `apps/ministry-maps/src/app/app-routes.ts`, `src/environments/environment.ts`
- `apps/ministry-maps/src/models/designation.ts`, `territory.ts`, `congregation.ts`,
  `enums/{designation-status,role}.ts`
- `apps/ministry-maps/e2e/seed/default.seed.ts`, `e2e/seed/factories/{territory,designation,congregation,user}.factory.ts`
- `apps/ministry-maps/e2e/fixtures/{auth,database}.fixture.ts`
- `apps/ministry-maps/docs/README.md`, `docs/domain/data-model.md`, `docs/domain/roles-and-permissions.md`,
  `docs/domain/glossary.md`, `docs/features/territories-management.md`
