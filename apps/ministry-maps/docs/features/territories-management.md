# Territories management (`UC-TERR`)

This document describes the behavioural use cases for the `/territories` screen: the congregation's
territory list, its search/sort/filter tooling, territory CRUD, drag-and-drop reordering, alert badges and
their resolution dialogs, the visit-history dialog, and CSV export.

**Route:** `/territories`
**Actors:** `ADMIN`, `ELDER`, `ORGANIZER`, `SUPERINTENDENT`, `APP_ADMIN` can reach the page (see
[`../domain/roles-and-permissions.md`](../domain/roles-and-permissions.md)); `PUBLISHER` is redirected to
`/welcome`; anonymous visitors are redirected to `/login`. Within the page, `ORGANIZER` sees a materially
reduced UI (no overflow menu, no edit/delete/alert-resolution on list items) — see the _Role gating_ group.
Field/model shapes referenced below are defined in [`../domain/data-model.md`](../domain/data-model.md);
pt-BR ↔ English vocabulary is in [`../domain/glossary.md`](../domain/glossary.md).

### Listing and city scope

#### UC-TERR-01 — List shows only the signed-in user's congregation territories

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (3 territories in `seed-congregation`); plus 1 extra territory with a different `congregationId`
- **Steps:** 1. sign in as admin → 2. open `/territories`
- **Expected UI:** `territories-list` (`data-testid`) renders only the 3 territories whose `congregationId === seed.ids.congregation`; the foreign territory never appears, in any city filter state
- **Expected persistence:** `db.queryWhere(db.collections.territories, 'congregationId', '==', seed.ids.congregation)` returns exactly the 3 baseline territories; `db.getCollectionDocs(db.collections.territories)` returns 4 (baseline + foreign)
- **Edge cases:** the query (`getAllByCongregation`) has no `city` clause — city is filtered client-side, so a large congregation always downloads its full territory set
- **Priority:** P0 · **Gaps:** none

#### UC-TERR-02 — City select mirrors `congregation.cities`, "Todas" is a synthetic last option, location pre-selection applied

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (`cities: ['São Paulo', 'Osasco']`)
- **Steps:** 1. open `/territories` → 2. inspect `territories-city-filter` (`data-testid`) options → 3. select `São Paulo` (default) → 4. select `Todas`
- **Expected UI:** options are, in order, `São Paulo`, `Osasco`, `Todas` (cities first, in `congregation.cities` array order, `Todas` always last). The component `<kingdom-apps-city-select>` pre-selects the city resolved via `CityLocatorService` (using background IP geolocation from `freeipapi.com` without permission prompts, or falling back to `cities[0]`), listing territories for that city; selecting `Todas` shows all 3, sorted **alphabetically by `city`** (Osasco's territory first, then the two São Paulo ones) — a different sort rule than the per-city view
- **Expected persistence:** `db.getDoc(db.collections.congregations, seed.ids.congregation)` has `cities: ['São Paulo', 'Osasco']` in that order
- **Edge cases:** `Todas` never applies the "Ordem de Cadastro"/"Última Visita" sort chosen in the sort dialog — it is hard-coded to `city.localeCompare` in `territoriesFilterPipe`
- **Priority:** P0 · **Gaps:** no `data-testid` on individual `<option>`s

#### UC-TERR-03 — Empty state: selected city has no territories

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline; congregation's `cities` extended with `'Guarulhos'` (no territory in that city)
- **Steps:** 1. open `/territories` → 2. select `Guarulhos`
- **Expected UI:** `territories-list` container still renders (the `@if` on the observable is still truthy) but contains zero `territory-list-item` rows
- **Expected persistence:** `db.queryWhere(db.collections.territories, 'city', '==', 'Guarulhos')` returns an empty array
- **Edge cases:** no dedicated "nenhum território encontrado" copy exists — the section is simply empty
- **Priority:** P2 · **Gaps:** no empty-state message/testid to assert against; test must assert row count `0`

#### UC-TERR-04 — Empty congregation (no cities) falls back to "Todas"

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** congregation with `cities: []` and 0 territories
- **Steps:** 1. sign in as a user of that congregation → 2. open `/territories`
- **Expected UI:** `CityLocatorService.resolvedCity()` resolves to `ALL_OPTION` (`'ALL'`), preventing the `undefined` assignment crash. The page renders gracefully without errors. While territories or city resolution are in-flight, a `<lib-spinner>` (`data-testid="territories-loading"`) is displayed and the city selector is disabled.
- **Expected persistence:** `db.getDoc(db.collections.congregations, id)` has `cities: []`; `db.getCollectionDocs(db.collections.territories)` is empty
- **Priority:** P1 · **Gaps:** resolved via `CityLocatorService` fallback

#### UC-TERR-38 — Row summary shows address, city only under "Todas", Observação, badges and last visit

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (`seed-territory-3`: city `São Paulo`, address `Rua Harmonia, 300 - Vila Madalena`, `note` `Prédio com portaria, falar com o porteiro.`, `isBibleStudent: true`, `lastVisit` `2024-03-12`)
- **Steps:** 1. open `/territories` and select `São Paulo` → 2. select `Todas`
- **Expected UI:** each `territory-list-item` has a 3-column subgrid layout (icon | content | actions) and no lateral indicator bar or drag handle. The content column shows: (1) address with people count `, N pessoa(s)` when `peopleQuantity` is set, plus the `city` appended as ` - <city>` in muted text at address size (`showCity`) only while `Todas` is selected; (2) the shared `note` (`Observação`) as `Notas: <note>` (`t-caption`) below the address when non-empty, with alert badges in a row below it (UC-TERR-27); (3) `Última visita: dd/MM/yyyy` with the latest `recentHistory` outcome icon when `lastVisit` is set (omitted when `lastVisit` is null/undefined). The right column stacks the ⋮ menu button above the expand/collapse chevron
- **Expected persistence:** `db.getDoc(db.collections.territories, 'seed-territory-3').city === 'São Paulo'` (display choice only; no write)
- **Edge cases:** empty `note` omits the `Notas:` line, and when all badges are empty too `.territory-list-item__notes` is omitted; a territory without `recentHistory` shows no outcome icon even when `lastVisit` is present
- **Priority:** P1 · **Gaps:** none

### Search

#### UC-TERR-05 — Multi-word search AND-matches across `address` and `note`

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline; seed 1 extra territory `address: 'Rua das Flores, 123 - Vila Mariana'`, `note: 'Prédio com portaria, falar com o porteiro.'` (the `buildTerritory` default note)
- **Steps:** 1. open `/territories`, select `Todas` → 2. type `flores porteiro` into `lib-search-input`
- **Expected UI:** only the extra territory remains in `territories-list`; typing `flores inexistente` (a word matching neither field) yields zero results
- **Expected persistence:** `db.getDoc(db.collections.territories, id).address` and `.note` both contain the searched substrings (assert the seeded strings the UI is filtering over)
- **Edge cases:** `territoriesFilterPipe` builds the haystack as `(t.address + t.note).toLowerCase()` with **no separator** between the two fields — a search term that spans the literal boundary (last chars of `address` + first chars of `note`) can match even though it is not a real substring of either field alone; `searchTerm.split(' ')` on a string with repeated/leading/trailing spaces produces empty-string terms which match everything (harmless no-op)
- **Priority:** P0 · **Gaps:** no `data-testid` on the search input (relies on `lib-search-input` component internals)

#### UC-TERR-06 — Search is case-insensitive but accent-sensitive

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (territory `seed-territory-1`, address `Rua das Acácias, 45 - Pinheiros`)
- **Steps:** 1. open `/territories`, select `Todas` → 2. search `ACÁCIAS` (uppercase, correct accent) → 3. clear, search `acacias` (no accent)
- **Expected UI:** step 2 shows `seed-territory-1` (case folded via `.toLowerCase()` on both sides); step 3 shows **zero** results because `á` and `a` are never normalised/stripped by the pipe
- **Expected persistence:** `db.getDoc(db.collections.territories, 'seed-territory-1').address === 'Rua das Acácias, 45 - Pinheiros'`
- **Edge cases:** this is current, intended-looking behaviour (not flagged as a defect) but must be documented since a naive test author would expect accent-insensitive search
- **Priority:** P1 · **Gaps:** none

### Sorting

#### UC-TERR-07 — "Ordem de Cadastro" sorts by saved `positionIndex`

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline, city `São Paulo` selected (`seed-territory-1` `positionIndex 0`, `seed-territory-3` `positionIndex 2`)
- **Steps:** 1. open `/territories` (default sort is `SAVED_INDEX`, city `São Paulo`)
- **Expected UI:** `Rua das Acácias, 45 - Pinheiros` (index 0) renders above `Rua Harmonia, 300 - Vila Madalena` (index 2)
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-1').positionIndex === 0`; `db.getDoc(db.collections.territories,'seed-territory-3').positionIndex === 2`
- **Edge cases:** territories missing `positionIndex` sort as `0` (`t1.positionIndex ?? 0`), so they float to the top ahead of explicitly-indexed items
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-08 — "Última Visita" sorts by `lastVisit`

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline, city `São Paulo`; `seed-territory-1` last visit `2024-03-10` (`REVISIT`), `seed-territory-3` last visit `2024-03-12` (`SPOKE`)
- **Steps:** 1. open the sort/filter dialog → 2. choose `Última Visita` in "Ordenar por" → 3. "Aplicar"
- **Expected UI:** order flips ascending by `lastVisit` — `seed-territory-1` (2024-03-10) now above `seed-territory-3` (2024-03-12)
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-1').lastVisit` and `.../seed-territory-3').lastVisit` reflect the seeded dates
- **Edge cases:** a territory with no `lastVisit` sorts as epoch `0` (oldest first), so unvisited territories always float to the top of this sort
- **Priority:** P1 · **Gaps:** none

### Sort/filter dialog

#### UC-TERR-09 — "Estudantes da Bíblia" toggle (default ON) hides bible-student territories when turned off

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (`seed-territory-3` has `isBibleStudent: true`), city `São Paulo`
- **Steps:** 1. open `/territories` (both São Paulo territories visible by default) → 2. open the sort/filter dialog (title `Ordenar e Filtrar`) → 3. untick "Estudantes da Bíblia" (secondary text `Filtrar territórios com estudantes da Bíblia`) → 4. "Aplicar"
- **Expected UI:** `Rua Harmonia, 300 - Vila Madalena` disappears from the list; toggling it back on restores it
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-3').isBibleStudent === true`
- **Edge cases:** the toggle's default is `true` in `TERRITORY_SORT_FILTER_CONFIG.filterConfigs.initial`, so bible-student territories are visible on a fresh page load without any user action
- **Priority:** P1 · **Gaps:** no `data-testid` on the toggle

#### UC-TERR-10 — "Territórios que Mudaram" toggle (default OFF) reveals unresolved-moved territories

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline; plus 1 territory with `recentHistory` containing a `MOVED` (`2`) entry, `isResolved: false`, and a non-empty `note`
- **Steps:** 1. open `/territories`, select `Todas` (moved territory absent by default) → 2. open sort/filter dialog → 3. tick "Territórios que Mudaram" (secondary text `Incluir territórios que mudaram de endereço`) → 4. "Aplicar"
- **Expected UI:** the moved territory appears in `territories-list` only after ticking the toggle
- **Expected persistence:** `db.getSubcollectionDocs(db.collections.territories, tid, db.historySubcollection)` or `db.getDoc(...).recentHistory` has an entry `{ visitOutcome: 2, isResolved: false }`
- **Edge cases:** `TerritoryAlertsBO.hasRecentlyMoved` ignores entries with `isResolved: true` — a resolved MOVED entry is shown regardless of this toggle
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-11 — Icon `<select>` filter narrows the list to one `TerritoryIcon`

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline, city `São Paulo` (`seed-territory-1` icon `cp`/`Casal`, `seed-territory-3` icon `m`/`Homem`)
- **Steps:** 1. open sort/filter dialog → 2. select `Homem` under "Ícone" (placeholder `Todos`) → 3. "Aplicar"
- **Expected UI:** only `Rua Harmonia, 300 - Vila Madalena` remains
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-3').icon === 'm'`
- **Edge cases:** clearing back to `Todos` (empty string) restores both; `icon` and city/text filters are cumulative (AND), not exclusive alternatives
- **Priority:** P2 · **Gaps:** none

#### UC-TERR-12 — ⚠ Active-filter badge counts the default toggle as "active" from first render

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. open `/territories` fresh (no interaction with the sort/filter dialog yet)
- **Expected UI:** the `sort-filter__badge` next to the filter icon already shows `1`. `SortFilterComponent.activeFilterCount` compares `currentValue().filters` against `initialValue()` (the component's own `input()`, defaulting to `{ sort: undefined, filters: undefined }`) — **not** against `config.filterConfigs.initial`. Since `includeBibleStudent: true` differs from that empty baseline, it is counted even though the user changed nothing
- **Expected persistence:** N/A (client-only UI state); assert against the config default `TERRITORY_SORT_FILTER_CONFIG.filterConfigs.initial === { includeBibleStudent: true }`
- **Edge cases:** counter-intuitively, explicitly **unticking** "Estudantes da Bíblia" (setting it to `false`) drops the badge back to `0`, because `countActiveFilters` excludes any current value that is `false`/`''`/`null`/`undefined` regardless of whether it differs from a baseline — so the badge does not mean "N filters differ from the app default", it means "N filter values are currently truthy and differ from an empty object"
- **Priority:** P2 · **Gaps:** `⚠ suspected defect` — badge baseline should be `config.filterConfigs.initial`, not the unset `initialValue` input; test must assert `1` on fresh load, not `0`

#### UC-TERR-13 — Sort/filter state persists in `localStorage` across reload

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. open `/territories` → 2. open sort/filter dialog → 3. choose `Última Visita`, tick "Territórios que Mudaram" → 4. "Aplicar" → 5. reload the page
- **Expected UI:** after reload, `territories-list` is already sorted by last visit without reopening the dialog (the component re-emits on `ngOnInit`)
- **Expected persistence:** browser `localStorage.getItem('sort-filter-state')` (fixed key — `storeFilterState` is set on `<lib-sort-filter>` without a custom `[storageKey]`) equals a JSON string of shape `{ "sort": "LAST_VISIT", "filters": { "includeBibleStudent": true, "includeMoved": true, "icon": "" } }`
- **Edge cases:** persisted state is global per browser origin, not scoped per user/congregation — signing in as a different user in the same browser profile inherits the previous session's sort/filter
- **Priority:** P1 · **Gaps:** none (Playwright can read `localStorage` via `page.evaluate`)

### Create dialog

#### UC-TERR-14 — Required-field validation blocks submit

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. click the floating "+" button (`title="Adicionar Território"`) → 2. observe the `Endereço` field is empty → 3. clear/leave it empty
- **Expected UI:** dialog title `Adicionar Território`; submit button (`Adicionar`) is `disabled` while `Endereço` is empty (the only field with no default value and `Validators.required`); typing any address enables it. Under the `Observação` textarea (`#note`) a caption (`territory-note-hint`, `t-caption`, linked via `aria-describedby="territory-note-hint"`) reads `Não inclua dados pessoais dos moradores (como nomes, telefones ou informações de saúde).`
- **Expected persistence:** N/A — no document is written while invalid
- **Edge cases:** `Cidade`, `Ícone` and `Quantidade de pessoas` all ship with non-empty defaults (`cities[0]`, `m`, `1`), so in practice only `Endereço` gates the button on a fresh form
- **Priority:** P0 · **Gaps:** no `data-testid`s on the manage-dialog form fields (rely on `#territory-address`, label text)

#### UC-TERR-15 — City prefills from the currently selected city filter

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. select city `Osasco` in the page filter → 2. click "+"
- **Expected UI:** the `Cidade` `<select>` inside the dialog opens pre-set to `Osasco`; if the page filter is `Todas` instead, it falls back to `data.cities[0]` (`São Paulo`)
- **Expected persistence:** after filling `Endereço` and submitting, the new doc's `city === 'Osasco'`
- **Edge cases:** `Cidade` options only list `congregation.cities` — a territory cannot be created in a city outside that list from this dialog
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-16 — Bible-student toggle reveals the instructor field; ⚠ re-checking clears it

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. open the create dialog → 2. tick `Estudando a Bíblia` → 3. type a name into `Instrutor` (placeholder `Nome do Instrutor`) → 4. untick, then re-tick `Estudando a Bíblia`
- **Expected UI:** `Instrutor` only renders while the checkbox is checked; after step 4 the field is visible again but **empty** — `isBibleStudent.valueChanges` calls `bibleInstructor.reset()` whenever the emitted value is truthy, wiping whatever was typed
- **Expected persistence:** submitting right after step 3 (without unchecking) would persist `bibleInstructor` as typed; submitting after step 4 persists `bibleInstructor: null` (the form control's `reset()` value is serialized as `null` by the Firestore write)
- **Edge cases:** on **edit** of an existing bible-student territory the field is correctly pre-filled, because `patchValue` runs before the listener is attached — the data loss only happens from interactively toggling within one dialog session
- **Priority:** P2 · **Gaps:** `⚠ suspected defect` — listener should reset on the _false_ transition, not the _true_ one

#### UC-TERR-17 — `positionIndex` is allocated as max+1 per city on create

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline, city `São Paulo` (`positionIndex` 0 and 2 already used)
- **Steps:** 1. select `São Paulo` → 2. "+" → 3. fill `Endereço` → 4. "Adicionar"
- **Expected UI:** dialog closes; new item appears in the São Paulo list
- **Expected persistence:** `getNextPositionIndexForCity('São Paulo')` queries `where('city','==','São Paulo')` + `orderBy('positionIndex','desc')` + `limit(1)`, so the new doc's `positionIndex === 3` (last used `2`, plus 1); assert via `db.queryWhere(db.collections.territories,'city','==','São Paulo')` and check the max
- **Edge cases:** the allocation query is **not** scoped by `congregationId` (see [`data-model.md §4.3`](../domain/data-model.md#43-positionindex-is-allocated-per-city)) — seeding another congregation's territory in the same city with a higher `positionIndex` changes the number a fresh territory receives here
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-18 — Create vs edit dialog: title and submit label differ

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. click "+" (create) → observe → 2. cancel → 3. open the menu on `seed-territory-1` → `Editar` (edit) → observe
- **Expected UI:** create: title `Adicionar Território`, submit button text `Adicionar`; edit: title `Editar Território`, submit button text `Salvar`; both share `Cancelar` and show the `Observação` personal-data caption (`territory-note-hint`, `aria-describedby` on `#note`)
- **Expected persistence:** N/A (pure UI)
- **Edge cases:** the spinner shown while `isSubmitting` replaces the label text in both modes, so a slow submit briefly hides `Adicionar`/`Salvar`
- **Priority:** P2 · **Gaps:** none

### Edit dialog

#### UC-TERR-19 — Edit dialog pre-fills existing values and persists a merged diff

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (`seed-territory-2`: Osasco, `Av. dos Autonomistas, 1200 - Centro`, icon `w`)
- **Steps:** 1. open the menu on `seed-territory-2` → `Editar` → 2. verify `Cidade=Osasco`, `Endereço=Av. dos Autonomistas, 1200 - Centro`, `Ícone=Mulher` are pre-filled → 3. change `Endereço` to `Av. dos Autonomistas, 1200 - Centro (fundos)` → 4. `Salvar`
- **Expected UI:** dialog closes; the list item re-renders (live `collectionData` listener) with the new address
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-2').address === 'Av. dos Autonomistas, 1200 - Centro (fundos)'`; unchanged fields (`city`, `icon`, `positionIndex`) retain their original values, since submission spreads `{ ...data.territory, ...form.value }`
- **Edge cases:** the form's `note` control has no validator and starts `''` — editing a territory whose `note` was previously unset always shows an empty textarea, never `undefined`
- **Priority:** P0 · **Gaps:** none

### Delete territory

#### UC-TERR-20 — Delete confirmation, doc removal, and orphaned history

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (`seed-territory-1`, which has 2 `history` subcollection docs)
- **Steps:** 1. open the menu on `seed-territory-1` → `Apagar` → 2. observe the confirmation dialog → 3. `Confirmar`
- **Expected UI:** dialog title `Excluir Território`; body text exactly `Você realmente deseja excluir este território?` then `Essa ação não poderá ser desfeita`; footer buttons `Cancelar` / `Confirmar`; after confirming, the item disappears from `territories-list`
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-1')` is `undefined`; `db.getSubcollectionDocs(db.collections.territories, 'seed-territory-1', db.historySubcollection)` still returns its **2** history docs — `TerritoryRepository.delete` only calls Firestore `deleteDoc` on the parent, Firestore never cascade-deletes subcollections
- **Edge cases:** clicking `Cancelar` closes the dialog with no request sent and the territory remains
- **Priority:** P0 · **Gaps:** `⚠ suspected defect` — orphaned `history` subcollection after delete; test should assert the subcollection **survives** (reality), not that it is cleaned up

### Manual reordering (drag-and-drop)

#### UC-TERR-21 — Dragging the row reorders it and persists `positionIndex` via a batched transaction

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline, city `São Paulo` selected, sort `Ordem de Cadastro` (default) — required for drag to be enabled
- **Steps:** 1. drag from the address of `Rua das Acácias, 45 - Pinheiros` (non-interactive area, not a button) onto `Rua Harmonia, 300 - Vila Madalena` using a mouse sequence (`hover` → `mouse.down()` → stepped `mouse.move()` → `mouse.up()` via `dragRowByMouse`; `dragTo()` does not drive CDK)
- **Expected UI:** the whole row is draggable — there is no drag handle (`cdkDragHandle` is never rendered). Mouse start delay is `0` (`[cdkDragStartDelay]="{ touch: 400, mouse: 0 }"`); on drop the list re-renders in the new order (optimistic local update)
- **Expected persistence:** `moveItemInArray` recomputes `positionIndex` by array index and `handleTerritoryDrop` writes only changed items via `batchUpdate`; assert `positionIndex === 0` for `seed-territory-3` and `positionIndex === 1` for `seed-territory-1` after moving index 0 below the next row (the per-city São Paulo list has 2 rows)
- **Edge cases:** dropping at the same index (`previousIndex === currentIndex`) writes nothing
- **Priority:** P1 · **Gaps:** requires Playwright's low-level mouse API, not `dragTo()`

#### UC-TERR-22 — Manual reorder is enabled only per city in "Ordem de Cadastro"

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. select `São Paulo` (default `Ordem de Cadastro` sort) → 2. select `Todas` → 3. select `São Paulo` and switch sort to `Última Visita` → 4. switch sort back to `Ordem de Cadastro`
- **Expected UI:** no drag handle exists in any state; rows carry `cdkDragDisabled` (and the `cdk-drag-disabled` class) only when `selectedCity() === ALL_OPTION` or `sortBy !== SAVED_INDEX`
- **Expected persistence:** N/A (client-only gating — `positionIndex` values in Firestore stay untouched)
- **Edge cases:** switching back to `Ordem de Cadastro` removes `cdk-drag-disabled` without a reload
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-40 — Touch reorder requires holding past 400ms before moving; a quick swipe scrolls instead

- **Actor:** Admin (touch-enabled browser context, `hasTouch: true`)
- **Route:** `/territories`
- **Preconditions (seed):** default baseline, city `São Paulo` selected, sort `Ordem de Cadastro`
- **Steps:** 1. `touchstart` on the address of `Rua das Acácias, 45 - Pinheiros` and move/release within 60ms → 2. `touchstart` again, hold 500ms without moving, then move onto `Rua Harmonia, 300 - Vila Madalena` and release (CDP `Input.dispatchTouchEvent` via `touchRow`)
- **Expected UI:** touch start delay is `400` (`[cdkDragStartDelay]="{ touch: 400, mouse: 0 }"`); moving before 400ms elapses cancels the CDK drag sequence so the list scrolls normally and the order does not change, whereas moving after 400ms starts the drag and dropping reorders the row
- **Expected persistence:** the quick swipe leaves `positionIndex` unchanged in Firestore; the hold-and-drop updates `positionIndex` like UC-TERR-21
- **Edge cases:** the row uses `user-select: none` to prevent text selection during a hold and calls `preventDefault()` on `contextmenu` outside buttons/fields so long-press does not open a browser menu; presses starting on inner `button`, `textarea` or `input` stop `touchstart`/`mousedown` propagation so they do not start a drag
- **Priority:** P1 · **Gaps:** CDP touch dispatch is Chromium-only (the suite runs `chromium` only)

### Alert badges

Alert conditions are computed in `TerritoryAlertsBO` purely from the parent doc's `recentHistory` array
(never the full `history` subcollection). There is **no** badge or alert tied to the `NOT_ANSWERED` (`1`)
outcome — only bible-student, `MOVED` (unresolved), `ASKED_TO_NOT_VISIT_AGAIN` (unresolved), and
`isRevisit` drive a badge.

#### UC-TERR-23 — "Estudante" badge for bible-study territories

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (`seed-territory-3`: `isBibleStudent: true`)
- **Steps:** 1. select `São Paulo`
- **Expected UI:** `Rua Harmonia, 300 - Vila Madalena` shows a badge with text `Estudante` and `title="Essa pessoa é um estudante da Bíblia"`
- **Expected persistence:** `db.getDoc(db.collections.territories,'seed-territory-3').isBibleStudent === true`
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-24 — "Mudou" badge for an unresolved `MOVED` entry

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** 1 territory with `recentHistory` containing `{ visitOutcome: 2, isResolved: false }`
- **Steps:** 1. open `/territories`
- **Expected UI:** badge text `Mudou`, `title="Essa pessoa se mudou"`
- **Expected persistence:** `db.getDoc(...).recentHistory` contains that unresolved `MOVED` entry
- **Edge cases:** setting `isResolved: true` on that same entry removes the badge without any other change
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-25 — "Não quer visitas" badge

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** 1 territory with `recentHistory` containing an unresolved `ASKED_TO_NOT_VISIT_AGAIN` (`3`) entry
- **Steps:** 1. open `/territories`
- **Expected UI:** badge text `Não quer visitas`, `title="Essa pessoa disse que não quer ser visitada por uma Testemunha de Jeová"`
- **Expected persistence:** `db.getDoc(...).recentHistory` entry has `visitOutcome === 3`
- **Edge cases:** the alert remains active until manually resolved (`isResolved: true`) — there is no automatic expiration window
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-26 — "Revisita" badge for any `isRevisit` entry

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (`seed-territory-3` has a `recentHistory` entry `{ visitOutcome: 0, isRevisit: true }`)
- **Steps:** 1. select `São Paulo`
- **Expected UI:** `Rua Harmonia, 300 - Vila Madalena` shows badge `Revisita`, `title="Essa pessoa foi marcada como revisita recentemente"` (alongside `Estudante`, since both conditions hold)
- **Expected persistence:** `db.getDoc(...,'seed-territory-3').recentHistory` has an entry with `isRevisit: true`
- **Edge cases:** unlike the moved/stop-visiting checks, `hasRecentRevisit` does **not** look at `isResolved` at all — only the `isRevisit` boolean matters
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-27 — Alert badges render below `Notas:` regardless of `note`

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** 1 territory with `note: ''`, `isBibleStudent: true`, and `recentHistory` containing an unresolved `MOVED` entry (enable `Territórios que Mudaram` so the row is listed — UC-TERR-10)
- **Steps:** 1. open `/territories` and apply that filter → observe `.territory-list-item__badges`
- **Expected UI:** `Mudou` and `Estudante` badges (`data-testid="territory-alert-badge"`) render visibly in `.territory-list-item__badges` below the address, even with `note` empty and `Notas:` omitted; when `note` is non-empty the badges row sits below `<span class="t-caption">Notas: {{ note }}</span>`
- **Expected persistence:** `db.getDoc(...).note === ''`, `.isBibleStudent === true`, `.recentHistory` has the unresolved `MOVED` entry
- **Edge cases:** when both `note` and all badges are empty `.territory-list-item__notes` is omitted; the ⋮ menu's alert-resolution items (`Mudou`, `Revisita`, `Não Visitar`) are computed independently of `note`
- **Priority:** P1 · **Gaps:** none

### Visit-history dialog

#### UC-TERR-28 — ⚠ "Histórico" loads the entire `history` subcollection, reversed, unordered

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (`seed-territory-1`: 2 history docs, `REVISIT` 2024-03-10 and `SPOKE` 2024-02-20)
- **Steps:** 1. open the menu on `seed-territory-1` → `Histórico`
- **Expected UI:** dialog title `Histórico de Visitas` (shared `HistoryDialogComponent`, also used by `/territories/assign` and `/work/:id`); each row is laid out horizontally as outcome icon on the left, title (`history.name`, falling back to `Sem nome` when empty/missing) over subtitle (visit `date | date`), and the optional `Revisita` badge on the right. The footer button is `Fechar`. `handleOpenHistory` calls `TerritoryRepository.getTerritoryVisitHistory(id)`, which reads **every** doc in `territories/{id}/history` with **no** `limit` and **no** `orderBy`, then `.reverse()`s the resulting array client-side — it does **not** read `recentHistory` and is **not** capped at 5
- **Expected persistence:** `db.getSubcollectionDocs(db.collections.territories, 'seed-territory-1', db.historySubcollection)` returns exactly 2 docs; assert the dialog shows both, not a subset
- **Edge cases:** because Firestore does not guarantee document order without an explicit `orderBy`, the displayed row order is not contractually chronological — a test asserting a specific row order is asserting incidental behaviour, not a guarantee
- **Priority:** P1 · **Gaps:** `⚠ suspected defect` — no `orderBy('date')`/`limit(5)` on the query; contrast with `/work/:id`'s history dialog, which renders the designation-embedded `history` array instead (see `data-model.md §4.2`)

#### UC-TERR-29 — "Histórico" menu item is always visible, even with zero visits

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** 1 territory with no `history` subcollection docs (`history: []` at seed time)
- **Steps:** 1. open the menu on that territory
- **Expected UI:** `Histórico` is still listed (it carries no `*libAuthorize` and no conditional `@if`, unlike `Editar`/`Apagar`); clicking it opens `Histórico de Visitas` with zero rows and only the `Fechar` button
- **Expected persistence:** `db.getSubcollectionDocs(db.collections.territories, tid, db.historySubcollection)` is empty
- **Edge cases:** contradicts an "affordance hidden when empty" assumption — assert the menu item and the empty dialog **exist**, not that they are absent
- **Priority:** P2 · **Gaps:** none

### "Moved" alert resolution dialog

#### UC-TERR-30 — Resolve "Mudou" alert: mark as resolved, delete, or edit

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** 1 territory with non-empty `note` and `recentHistory` containing an unresolved `MOVED` entry
- **Steps:** 1. list-item menu → `Mudou` → 2. dialog title `Morador Mudou`, intro `Recentemente um publicador reportou que esse morador não está mais nesse endereço:`, report date, prompt `O que você quer fazer?` with 3 radio options: `Remover Marcação`, `Apagar Endereço`, `Editar Endereço` → 3. keep default `Remover Marcação` selected → 4. `Salvar`
- **Expected UI:** dialog closes; `Mudou` badge/menu item disappears from that territory (list is manually re-fetched, since "Firebase doesn't update changes on an array property")
- **Expected persistence:** `resolveTerritoryHistoryAlert` is called with the **full** `recentHistory` (not a filtered subset); the matching `MOVED` entry gets `isResolved: true` on both the parent's `recentHistory` (via `TerritoryRepository.update`) **and** the corresponding `history/{visitId}` subcollection doc (`setVisitHistory`) — assert both `db.getDoc(...).recentHistory` and `db.getSubcollectionDocs(db.collections.territories, tid, db.historySubcollection)` show `isResolved: true` for that entry
- **Edge cases:** choosing `Apagar Endereço` instead closes this dialog with that action, which the page maps to `handleRemoveTerritory` (same flow as UC-TERR-20, confirmation dialog and all — assert the parent doc is deleted); choosing `Editar Endereço` opens the manage dialog pre-filled (UC-TERR-19 flow) and does **not** itself resolve the alert
- **Priority:** P0 · **Gaps:** no `data-testid`s on the radio options (use `kingdom-apps-icon-radio` text content)

### "Revisita" / "Não Visitar" alert resolution dialogs

#### UC-TERR-31 — Resolving "Revisita" preserves unrelated `recentHistory` entries (fixed 2026-08)

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** 1 territory, non-empty `note`, `recentHistory` with **two** entries: (A) `{ isRevisit: true }` and (B) an unrelated unresolved `MOVED` (`visitOutcome: 2`) entry
- **Steps:** 1. menu → `Revisita` (only entry A is passed to the dialog: `territory.recentHistory.filter(h => h.isRevisit)`) → 2. dialog title `Revisita`, message `Um ou mais publicadores marcaram que esse território está sendo revisitado: `, report date and publisher name (if provided) → 3. `Remover Marcação`
- **Expected UI:** the `Revisita` badge disappears; the unrelated `Mudou` badge/menu item **remains** (entry B was never addressed and is no longer dropped — this is the fixed behavior)
- **Expected persistence:** `resolveTerritoryHistoryAlert` merges the updated entries back into the **full** `recentHistory` (matched by id) before persisting, so the parent doc's `recentHistory` keeps **both** entries: entry A with `isRevisit: false`, entry B untouched (`isResolved` still falsy). The `history` subcollection keeps both docs, with only entry A's doc rewritten (`isRevisit: false` via `setVisitHistory`)
- **Edge cases:** this reproduces identically for `Não Visitar` (`handleResolveStopVisitingAlert` filters by `visitOutcome === 3` the same way). Historical defect: before the 2026-08 fix, `recentHistory` was rewritten from only the filtered subset, silently dropping unrelated entries
- **Priority:** P1 · **Gaps:** none — the former `⚠ suspected defect` (Gap #7) was fixed and verified by this test

#### UC-TERR-32 — Resolve "Não Visitar" alert clears the badge

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** 1 territory, non-empty `note`, `recentHistory` with one unresolved `ASKED_TO_NOT_VISIT_AGAIN` (`3`) entry
- **Steps:** 1. menu → `Não Visitar` → 2. dialog title `Parar de Visitar`, message `Um ou mais publicadores marcaram que esse território pediu para não ser visitado: ` → 3. `Remover Marcação`
- **Expected UI:** `Não quer visitas` badge and `Não Visitar` menu item disappear
- **Expected persistence:** the matching entry's `isResolved` becomes `true` in both `recentHistory` and the `history/{visitId}` subcollection doc
- **Priority:** P1 · **Gaps:** none (resolving one alert type preserves unrelated `recentHistory` entries — see UC-TERR-31)

### Maps-link affordance

#### UC-TERR-33 — ⚠ No "open in Maps" button exists on this screen

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline (all 3 territories have a `mapsLink`, per `buildTerritory`'s default)
- **Steps:** 1. open `/territories` → 2. inspect a `territory-list-item`
- **Expected UI:** unlike `/territories/assign` (`territory-checkbox`) and `/work/:id` (`work-item`), the `territory-list-item` template never renders a maps button/icon — `mapsLink` is only ever captured/edited via the manage dialog's `Link do Maps` field (placeholder `https://goo.gl/maps/* ou https://maps.app.goo.gl/*`) and exported in the CSV; it is never opened from this screen
- **Expected persistence:** `db.getDoc(db.collections.territories, id).mapsLink` is set and round-trips through create/edit (see UC-TERR-14/19), but there is nothing to click here
- **Edge cases:** do **not** write a `window.open`/`page.on('popup')` test against `/territories` — that belongs to the assign/work feature docs; this entry exists only to record the gap for this screen
- **Priority:** P2 · **Gaps:** `⚠ suspected defect` (or at least an inconsistency) — no UI affordance despite the field being fully modelled and editable here

### Territory export (CSV + Excel)

#### UC-TERR-34 — Export downloads a pt-BR CSV, sorted by city

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. open the overflow menu (⋮ button) → `Exportar CSV (.csv)` → 2. `page.waitForEvent('download')`
- **Expected UI:** a success toast `Territórios exportados com sucesso.` appears; the download's suggested filename matches `mm-territorios-<timestamp>.csv` where `<timestamp>` is `new Date().toISOString().slice(0,19)` with `:`/`T` replaced by `-` (UTC time, e.g. `mm-territorios-2026-07-25-10-11-00.csv`)
- **Expected persistence:** read the downloaded file (`download.path()`/`createReadStream`) and assert: `;`-delimited, UTF-8 **BOM** (`\uFEFF`) prefix, header row exactly `Cidade;Endereço;Observação;Link do Mapa;Ícone;Estudante da Bíblia;Instrutor da Bíblia;Última Visita;Resultado da Última Visita`, one data row per `db.getCollectionDocs(db.collections.territories)` entry, rows sorted by `city.localeCompare` (Osasco before São Paulo), dates formatted `dd/MM/yyyy`, and the last column carrying the most recent visit's outcome in pt-BR (`Morador contatado`/`Ninguém atendeu`/`Morador mudou de endereço`/`Morador pediu para não ser visitado`/`Revisita`; empty when the territory has no recent history)
- **Edge cases:** `bibleInstructor` is exported as the **raw stored id** (e.g. `seed-user-publisher-1`), not a resolved display name — the CSV never joins against `users`; `;` characters inside `note`/`address` are replaced with `,` to protect the delimiter
- **Priority:** P1 · **Gaps:** requires `page.waitForEvent('download')`

#### UC-TERR-34b — Export downloads a valid `.xlsx`, sorted by city

- **Actor:** Admin
- **Route:** `/territories`
- **Preconditions (seed):** default baseline
- **Steps:** 1. open the overflow menu (⋮ button) → `Exportar Excel (.xlsx)` → 2. `page.waitForEvent('download')`
- **Expected UI:** the same success toast; suggested filename `mm-territorios-<timestamp>.xlsx`
- **Expected persistence:** read the downloaded workbook and parse its first worksheet (the built-in OOXML reader in `e2e/utils/csv-download.util.ts`): the same 9 headers as the CSV, one row per territory in the same city order, `dd/MM/yyyy` last-visit string and the same pt-BR outcome label in the last column. The workbook is a real OOXML package (Shared Strings Table), so pt-BR accents and coordinates render unchanged on desktop (OnlyOffice, Excel) and mobile (Google Sheets Android/iOS)
- **Edge cases:** an empty congregation still exports a header-only workbook (see J-08)
- **Priority:** P1 · **Gaps:** none

#### UC-TERR-35 — Export/overflow menu hidden for `ORGANIZER`, visible for `ELDER`

- **Actor:** Organizer
- **Route:** `/territories`
- **Preconditions (seed):** default baseline; users with `role: 'ORGANIZER'` and `role: 'ELDER'`
- **Steps:** 1. sign in as each user → 2. open `/territories`
- **Expected UI:** for `ORGANIZER`, the `⋮` overflow button (`*libAuthorize="[APP_ADMIN, SUPERINTENDENT, ADMIN, ELDER]"`) is absent — neither `Exportar CSV (.csv)` nor `Exportar Excel (.xlsx)` is reachable; for `ELDER`, the overflow button and both export items are present
- **Expected persistence:** N/A (client-side gating only; the role↔uid baseline mapping is asserted once in the seeding smoke suite)
- **Edge cases:** `ELDER` can now export, matching its list-item edit permissions (see UC-TERR-36); `ORGANIZER` remains excluded
- **Priority:** P1 · **Gaps:** none

### Role gating

#### UC-TERR-36 — List-item menu (`EDIT_ALLOWED`) excludes `ORGANIZER`

- **Actor:** Organizer (harness extension needed)
- **Route:** `/territories`
- **Preconditions (seed):** default baseline; a user with `role: 'ORGANIZER'`
- **Steps:** 1. sign in as organizer → 2. open the menu on any `territory-list-item`
- **Expected UI:** only `Histórico` is visible (ungated); `Editar`, the alert-resolution actions (`Mudou`/`Revisita`/`Não Visitar`), the separators and `Apagar` are all hidden — `EDIT_ALLOWED = [ADMIN, ELDER, SUPERINTENDENT]` (see [`territory-roles.config.ts`](../../src/app/features/territory/config/territory-roles.config.ts)) does not include `ORGANIZER`, and `*libAuthorize` clears content when there is no matching role
- **Expected persistence:** N/A (client-side gating only — a malicious `ORGANIZER` could still call the repository directly; there is no Firestore security-rule assertion in scope here)
- **Edge cases:** `APP_ADMIN` bypasses every `*libAuthorize` check regardless of the listed roles (see [`roles-and-permissions.md §4`](../domain/roles-and-permissions.md#4-in-template-authorization--libauthorize))
- **Priority:** P1 · **Gaps:** `signInAs('organizer')` harness extension needed

#### UC-TERR-37 — Anonymous access redirects to `/login`

- **Actor:** Anonymous
- **Route:** `/territories`
- **Preconditions (seed):** none required (already covered by `apps/ministry-maps/e2e/tests/territories.spec.ts`)
- **Steps:** 1. `page.goto('/territories')` without signing in
- **Expected UI:** `page` URL becomes `/login`
- **Expected persistence:** N/A (auth guard, no Firestore write); assert `db.getCollectionDocs(db.collections.territories)` still equals the untouched baseline (3 docs) to prove no side effect occurred
- **Edge cases:** a signed-in `PUBLISHER` hitting `/territories` is redirected to `/welcome`, not `/login` — do not conflate the two redirects
- **Priority:** P0 · **Gaps:** none — already exercised by the existing spec; do not duplicate the exact same assertion in a new spec file, extend it instead

### Expand/collapse and Personal Note

#### UC-TERR-39 — Every row has a chevron; expanded details show the Personal Note and (with visits) Histórico de visitas

- **Actor:** any role that reaches the page
- **Route:** `/territories`
- **Preconditions:** none; Personal Notes are read from the device's notebook (`TerritoryNotesBO`, `ministry-maps.territory-notes`) only once a row is first expanded
- **Steps:** 1. open `/territories` → 2. click `territory-expand` on a row → 3. click `territory-note-edit` to edit and type, or click `territory-history`
- **Expected UI:**
  - Every row renders the chevron below its ⋮ menu button (`data-testid="territory-expand"`, `aria-expanded`, `title` `Mostrar detalhes` / `Ocultar detalhes`), even when the territory has no Personal Note and no visits.
  - Details live in the shared `TerritoryDetailsComponent` (also used by `/territories/assign`), spanning all 3 columns with `grid-template-columns: subgrid`, so each detail row aligns to the territory icon, content and action columns (`.territory-details__row` subgrid).
  - The Personal Note row (`territory-note`: `note-2` icon, note text or placeholder, pencil `territory-note-edit` titled `Editar nota`/`Concluir edição`) is always present in details. Saved note text keeps its line breaks (`white-space: pre-line`), truncates to 4 lines with ellipsis (`-webkit-line-clamp: 4` on a `-webkit-box`) and carries the full text (with line breaks) in its `title` attribute. When the territory has no Personal Note, it shows the muted placeholder `Adicione uma nota pessoal sobre este território.`
  - The `Histórico de visitas` row (`territory-history`: `time-17` icon, label, right chevron) renders only when `recentHistory` is non-empty; a divider border separates consecutive detail rows.
  - Personal Note lazy loading: `TerritoryDetailsComponent` wraps `<kingdom-apps-territory-personal-note>` (`TerritoryPersonalNoteComponent`) in `@defer (when expanded(); prefetch on idle)` and never injects `TerritoryNotesBO` itself. Until the first expand, `TerritoryPersonalNoteComponent` is not instantiated and `TerritoryNotesBO` does not run `reloadNotes()` (nothing reads the notebook from localStorage). `prefetch on idle` fetches the chunk ahead of time without instantiating anything. The `@defer (when …)` swap is one-time, so collapsing afterwards hides the row via the `collapsible` animation (`block-size: 0`, `content-visibility: hidden`) without destroying it.
  - Clicking the pencil turns the text/placeholder into a focused textarea (`territory-note-input`, `aria-label="Minhas notas"`, `field-sizing: content`, ten-line `max-block-size`, vertical-only resize `resize: vertical`); clicking `Concluir edição` shows the text or placeholder again.
  - Clicking `Histórico de visitas` emits the row's `history` output to the page's `handleOpenHistory` (loads the full `history` subcollection via `getTerritoryVisitHistory` and opens `HistoryDialogComponent` — UC-TERR-28); `Histórico` also remains in the ⋮ menu (UC-TERR-29).
- **Expected persistence:** the Personal Note is saved in device-local notebook storage one second after the last keystroke (`AUTOSAVE_DEBOUNCE_MS`), never written to Firestore (`note` and any `personalNote` field on the Territory doc stay untouched), and is shown again after a reload once the row is re-expanded. Saving an empty text removes it. Collapsing resets `isEditingNote` so re-expanding shows text rather than an open editor (text typed inside the debounce window is still saved by `noteControl`).
- **Edge cases:** a territory with no visits renders no `territory-history` row inside details (its visit history remains reachable via `Histórico` in the ⋮ menu); placeholder text has no `title` tooltip; `data-testid` prefix defaults to `territory` while `/territories/assign` passes `assign-territory` so its selectors stay `assign-territory-*`
- **Priority:** P1 · **Gaps:** none

## Testability gaps (summary)

- Only 4 `data-testid`s exist for this whole screen (`territories-heading`, `territories-list`,
  `territories-city-filter`, `territory-list-item`); every dialog, form field, menu item, badge, toggle and
  the search input must be selected by pt-BR text/role.
- No `data-testid` on: the sort/filter trigger button and its badge, the overflow-menu `⋮` trigger,
  the list-item `⋮` trigger and its menu items (`Editar`/`Histórico`/`Mudou`/
  `Revisita`/`Não Visitar`/`Apagar`), the FAB, and every field in the create/edit,
  delete, move-alert, generic-alert and history dialogs.
- Native/browser obstacles: CSV export uses a synthetic `<a download>` + `URL.createObjectURL` click (via shared `downloadFile` in `shared/utils/save-file.ts`),
  requiring `page.waitForEvent('download')`; drag-and-drop uses Angular CDK's pointer-event-based
  dragging, requiring a manual `mouse.down()/move()/up()` sequence (no native HTML5 drag events, so
  `dragTo()` will not work); there is no `mapsLink`/`window.open` affordance on this screen at all
  (see UC-TERR-33) despite one existing on `/territories/assign` and `/work/:id`.
- Harness extensions needed: `signInAs` only supports `'admin'`/`'publisher'` — every `ORGANIZER`, `ELDER`,
  `SUPERINTENDENT`, `APP_ADMIN` scenario in this document (UC-TERR-35, UC-TERR-36) needs a new seeded user
  and `ROLE_UIDS` entry before it can be automated.
- Documented current-behaviour-vs-defect items (see corresponding entries for the assertion to make today):
  ~~UC-TERR-04 (empty-congregation filter throws)~~ — **resolved** (falls back to `ALL_OPTION`), UC-TERR-12 (badge miscounts on fresh load), UC-TERR-16
  (bible-instructor cleared on re-check), UC-TERR-20 (orphaned `history` subcollection after delete),
  UC-TERR-28 (history dialog reads
  the unordered full subcollection, not `recentHistory`), UC-TERR-31 (alert resolution truncation —
  **fixed 2026-08**), UC-TERR-33 (no maps affordance on this screen).

## Sources

- `apps/ministry-maps/src/app/features/territory/pages/territories-page/territories-page.component.ts`
- `apps/ministry-maps/src/app/features/territory/pages/territories-page/territories-page.component.html`
- `apps/ministry-maps/src/app/features/territory/components/territory-list-item/territory-list-item.component.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-manage-dialog/territory-manage-dialog.component.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-delete-dialog/territory-delete-dialog.component.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-move-alert-dialog/territory-move-alert-dialog.component.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-generic-alert-dialog/territory-generic-alert-dialog.component.ts`
- `apps/ministry-maps/src/app/shared/components/dialogs/history-dialog/history-dialog.component.ts`
- `apps/ministry-maps/src/app/features/territory/bo/territory/territory.bo.ts`
- `apps/ministry-maps/src/app/features/territory/bo/territory-alerts/territory-alerts.bo.ts`
- `apps/ministry-maps/src/app/features/territory/bo/territory-csv-exporter/territory-csv-exporter.bo.ts`
- `apps/ministry-maps/src/app/shared/utils/territories-filter-pipe.ts`
- `apps/ministry-maps/src/app/features/territory/config/territory-filter.config.ts`
- `apps/ministry-maps/src/app/features/territory/config/territory-roles.config.ts`
- `apps/ministry-maps/src/app/repositories/firebase/firebase-territory-datasource.service.ts`
- `apps/ministry-maps/src/app/repositories/territories.repository.ts`
- `libs/common-ui/src/lib/components/sort-filter/sort-filter.component.ts`
- `libs/common-ui/src/lib/components/sort-filter/sort-filter-dialog/sort-filter-dialog.component.ts`
- `libs/common-ui/src/lib/components/sort-filter/sort-filter-dialog/sort-filter-dialog.component.html`
- `libs/common-ui/src/lib/components/sort-filter/types/sort-filter.model.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-checkbox/territory-checkbox.component.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-details/territory-details.component.ts`
- `apps/ministry-maps/src/app/features/territory/components/territory-personal-note/territory-personal-note.component.ts`
- `apps/ministry-maps/src/app/shared/utils/open-google-maps.ts`
- `apps/ministry-maps/src/models/territory.ts`, `src/models/territory-visit-history.ts`, `src/models/enums/visit-outcome.ts`
- `apps/ministry-maps/e2e/seed/default.seed.ts`, `e2e/seed/factories/territory.factory.ts`
- `apps/ministry-maps/e2e/tests/territories.spec.ts`, `e2e/page-objects/territories.page.ts`
- `apps/ministry-maps/docs/README.md`, `docs/domain/data-model.md`, `docs/domain/roles-and-permissions.md`, `docs/domain/glossary.md`
