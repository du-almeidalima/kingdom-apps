# Glossary — pt-BR ↔ English, and the UI label dictionary

The application UI is **pt-BR only**; there is no i18n layer. Selectors therefore depend on literal
Portuguese strings. This file is the shared vocabulary; screen-specific labels live in each
[`../features/*.md`](../features) document.

---

## 1. Domain vocabulary

Canonical domain definitions and preferred terminology live in [`../../GLOSSARY.md`](../../GLOSSARY.md) (mapped from the workspace root [`/GLOSSARY-MAP.md`](../../../../GLOSSARY-MAP.md)). This document retains only the verbatim UI label and E2E selector dictionary below.

---

## 2. Cross-app UI labels

Shared components, so these strings appear on many screens.

| Label (verbatim)                                                                           | Where                                                                                                                                                                 | Notes                                                                                |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `Cancelar`                                                                                 | every confirm dialog and form footer                                                                                                                                  | `ConfirmDialogComponent`                                                             |
| `Confirmar`                                                                                | every confirm dialog                                                                                                                                                  | `ConfirmDialogComponent` primary button                                              |
| `Ministry Maps`                                                                            | header                                                                                                                                                                | app name                                                                             |
| `Meu Perfil`                                                                               | header user button `title`                                                                                                                                            | always rendered (`#profile-link`); guests land on the guest profile page             |
| `Bem-Vindo {firstName}!`                                                                   | `/home` heading                                                                                                                                                       | first token of `User.name`                                                           |
| `Designar Territórios`                                                                     | `/home` card title **and** link                                                                                                                                       | → `/territories/assign`                                                              |
| `Crie listas com territórios e compartilhe com os publicadores`                            | `/home` card subtitle                                                                                                                                                 |                                                                                      |
| `Territórios`                                                                              | `/home` link and `/territories` heading                                                                                                                               | → `/territories`                                                                     |
| `Estatísticas`                                                                             | `/home` link                                                                                                                                                          | → `/territories/statistics`                                                          |
| `Histórico de Designações`                                                                 | `/home` link                                                                                                                                                          | → `/territories/designations`                                                        |
| `Congregação`                                                                              | `/home` card title, link, and `/congregation` heading                                                                                                                 | link → `/congregation` (`ADMIN` / `APP_ADMIN` only)                                  |
| `Administrar congregação e publicadores`                                                   | `/home` card subtitle                                                                                                                                                 |                                                                                      |
| `Pessoas`                                                                                  | `/home` link and `/congregation/users` heading                                                                                                                        | → `/congregation/users`                                                              |
| `Adicionar Congregação`                                                                    | `/congregation` button & dialog title                                                                                                                                 | `APP_ADMIN` only                                                                     |
| `Nome da Congregação`                                                                      | `/congregation` name-card caption                                                                                                                                     | name is edited through the adjacent pencil icon                                      |
| `Cidades`                                                                                  | `/congregation` card heading                                                                                                                                          | cities show a per-city territory count                                               |
| `Arraste para reordenar`                                                                   | `/congregation` cities hint                                                                                                                                           | drag a city row to change its order                                                  |
| `Adicionar`                                                                                | `/congregation` city-row button                                                                                                                                       | appends a new city to the congregation                                               |
| `Remover Cidade`                                                                           | `/congregation` dialog title                                                                                                                                          | final city removal confirmation dialog                                               |
| `Transferir para outra cidade` / `Excluir territórios`                                     | `Remover Cidade` dialog choice tiles                                                                                                                                  | resolution choices; a warning summarizes the effect                                  |
| `Transferir territórios` / `Excluir cidade e territórios`                                  | `Remover Cidade` dialog confirm button                                                                                                                                | label and primary/danger style follow the choice                                     |
| `Contatados` / `Ninguém atendeu` / `Mudaram` / `Não visitar` / `Revisita`                  | Designations history outcome labels                                                                                                                                   | Short labels for visit outcomes.                                                     |
| `Notificações`                                                                             | `/home` card title and link; `/notifications` heading                                                                                                                 | `APP_ADMIN` only → `/notifications`                                                  |
| `Nova Notificação`                                                                         | `/notifications` action; `/notifications/new` heading                                                                                                                 | `APP_ADMIN` only                                                                     |
| `Pré-visualizar`                                                                           | `/notifications/new` and detail screen buttons                                                                                                                        | opens the responsive notification dialog                                             |
| `Ativa` / `Inativa`                                                                        | notification list and detail status badge                                                                                                                             | `ACTIVE` / `INACTIVE`                                                                |
| `Encerrar` / `Ativar`                                                                      | detail screen status toggle button                                                                                                                                    | `Encerrar` while `Ativa`, `Ativar` while `Inativa`                                   |
| `Excluir Notificação`                                                                      | detail screen confirm dialog title                                                                                                                                    | removes the notification and its acknowledgments                                     |
| `Criar Link de Convite`                                                                    | `/congregation/users` FAB `title`                                                                                                                                     | `ADMIN` only                                                                         |
| `Minhas notas`                                                                             | `/profile` section link; `/profile/notes` heading; Personal Note textarea `aria-label`                                                                                | Personal Notes, kept only on the publisher's device                                  |
| `Mostrar detalhes` / `Ocultar detalhes`                                                    | row chevron `title` on `/territories` and `/territories/assign`                                                                                                       | expands the row's Personal Note and, when there are visits, `Histórico de visitas`   |
| `Histórico de visitas`                                                                     | expanded row action on `/territories` and `/territories/assign`                                                                                                       | shown when `recentHistory` is non-empty; opens the visit history dialog              |
| `Adicione uma nota pessoal sobre este território.`                                         | Personal Note row when empty in expanded details on `/territories` and `/territories/assign`, on `/work` items, or after clearing a note in place on `/profile/notes` | placeholder inviting the publisher to write a Personal Note                          |
| `Editar nota` / `Concluir edição`                                                          | Personal Note edit button `title` in expanded row details on `/territories` and `/territories/assign`, on `/profile/notes` cards and on `/work` items                 | turns the Personal Note into a textarea saved one second after the last keystroke    |
| `Não inclua dados pessoais dos moradores (como nomes, telefones ou informações de saúde).` | `Observação` caption in `Adicionar Território` / `Editar Território` dialog (`territory-note-hint`)                                                                   | shared caption warning admins not to write personal data into territory `Observação` |
| `Fazer backup` / `Restaurar backup`                                                        | `/profile/notes` icon button `title`/`aria-label` next to the heading                                                                                                 | desktop downloads `.mmnotes`; mobile opens the OS share sheet (`.mmnotes`, or `.txt` on Chromium); restore accepts `.mmnotes` and `.txt` |
| `Restaurar notas`                                                                          | restore dialog title                                                                                                                                                  |                                                                                      |
| `Substituir notas`                                                                         | restore dialog primary button                                                                                                                                         | replaces every local note with the file's                                            |

## 3. Visit dialog labels (`Concluir Visita` / `Editar Visita`)

Domain-level because the same four outcomes appear in the territory history and statistics.

| Label (verbatim)                                       | Bound value                                                                                     |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `Concluir Visita`                                      | dialog title (create)                                                                           |
| `Editar Visita`                                        | dialog title (edit)                                                                             |
| `Resultado da visita`                                  | section heading                                                                                 |
| `Morador contatado`                                    | `VisitOutcomeEnum.SPOKE` (`0`)                                                                  |
| `Ninguém atendeu`                                      | `VisitOutcomeEnum.NOT_ANSWERED` (`1`)                                                           |
| `Morador mudou de endereço`                            | `VisitOutcomeEnum.MOVED` (`2`)                                                                  |
| `Morador pediu para não ser visitado`                  | `VisitOutcomeEnum.ASKED_TO_NOT_VISIT_AGAIN` (`3`)                                               |
| `Aceitou revisita`                                     | `isRevisit` checkbox (`#revisit-checkbox`)                                                      |
| `Seu Nome` (+ red `*` when required)                   | `name` input (`#publisher-name`)                                                                |
| `Por favor, coloque o seu nome`                        | validation message shown when `isRevisit` is ticked and `name` is empty                         |
| `Minhas notas`                                         | section heading                                                                                 |
| `Anotações sobre esse território:`                     | Personal Note textarea label (`#personal-note`, `work-complete-note`) — kept only on the device |
| `Ficam salvas apenas neste aparelho. Ninguém mais vê.` | caption under the Personal Note textarea                                                        |
| `Concluir`                                             | submit button (create)                                                                          |
| `Atualizar`                                            | submit button (edit)                                                                            |
| `Cancelar`                                             | closes without saving                                                                           |

There is **no** option for `VisitOutcomeEnum.REVISIT` (`4`) — see
[`data-model.md §3.2`](./data-model.md#32-visitoutcomeenum--numeric).

The dialog has `disableClose = true`: it cannot be dismissed with `Escape` or a backdrop click, only via
`Cancelar` / `Concluir`.

## 4. Territory icon labels (`TerritoryIconTranslatorPipe`)

Used in the manage dialog, the CSV export and the list item's accessible text.

| Stored value | Label           |
| ------------ | --------------- |
| `m`          | `Homem`         |
| `w`          | `Mulher`        |
| `cp`         | `Casal`         |
| `c`          | `Criança/Jovem` |
| `o`          | `Outro`         |

## 5. Role labels (`getTranslatedRole`)

`App Admin.` · `Admin` · `Organizador` · `Ancião` · `Superintendente` · `Publicador`
(see [`roles-and-permissions.md`](./roles-and-permissions.md#1-roles)).

---

## 6. Writing selectors against pt-BR text

- Prefer `data-testid` where it exists, or the shared page objects under `apps/ministry-maps/e2e/page-objects/`.
- Otherwise use accessible-name queries with the **verbatim** string:
  `page.getByRole('button', { name: 'Concluir' })`.
- Accents matter: `Ninguém`, `Ancião`, `Estatísticas`, `Congregação`. Never normalise them.
- Some labels are duplicated across screens (`Designar Territórios` is both a card title and a link) —
  scope the query to a container or use `getByRole('link', …)`.
- Ids that exist and are stable enough to use today: `#profile-link`, `#revisit-checkbox`, `#publisher-name`, `#personal-note`.

---

## Sources

- `apps/ministry-maps/src/app/shared/components/header/header.component.ts`
- `apps/ministry-maps/src/app/features/home/pages/home-page/home-page.component.html`
- `apps/ministry-maps/src/app/features/work/components/work-item-complete-dialog/work-item-complete-dialog.component.ts`
- `apps/ministry-maps/src/app/shared/pipes/territory-icon-translator/territory-icon-translator.pipe.ts`
- `apps/ministry-maps/src/app/features/congregation/pages/users-page/users-page.component.html`
- `libs/common-ui/src/lib/components/confirm-dialog/confirm-dialog.component.ts`
- `apps/ministry-maps/src/models/enums/role.ts`
