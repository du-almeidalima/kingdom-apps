import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { AuthorizeDirective, IconButtonComponent, IconComponent, Icons, red400 } from '@kingdom-apps/common-ui';
import { Territory } from '../../../../../models/territory';
import mapTerritoryIcon, { isIconLarge } from '../../../../shared/utils/territory-icon-mapper';
import { TerritoryAlertsBO } from '../../bo/territory-alerts/territory-alerts.bo';
import { EDIT_ALLOWED } from '../../config/territory-roles.config';
import { VisitOutcomeEnum } from '../../../../../models/enums/visit-outcome';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { VisitOutcomeToIconPipe } from '../../../../shared/pipes/visit-outcome-to-icon/visit-outcome-to-icon.pipe';
import { DatePipe, NgClass } from '@angular/common';
import { TerritoryDetailsComponent } from '../territory-details/territory-details.component';

@Component({
  selector: 'kingdom-apps-territory-list-item',
  styleUrls: ['./territory-list-item.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="territory-list-item"
      data-testid="territory-list-item"
      (touchstart)="handlePressStart($event)"
      (mousedown)="handlePressStart($event)"
      (contextmenu)="handleContextMenu($event)"
    >
      <lib-icon
        class="territory-list-item__icon"
        [ngClass]="{ 'territory-list-item__icon--large': isIconLarge() }"
        [fillColor]="iconColor"
        [icon]="icon()"
      />
      <div class="territory-list-item__description">
        <div class="flex flex-col items-start gap-1">
          <h3 class="territory-list-item__title">
            <span>{{ territory().address }}</span>
            @if (showCity()) {
              <span class="territory-list-item__city"> - {{ territory().city }}</span>
            }
            @if (territory().peopleQuantity) {
              <span>, {{ territory().peopleQuantity }} pessoa(s)</span>
            }
          </h3>
          @if (territory().note || hasBadges()) {
            <div class="territory-list-item__notes">
              @if (territory().note) {
                <span class="t-caption">Notas: {{ territory().note }}</span>
              }
              @if (hasBadges()) {
                <div class="territory-list-item__badges">
                  @if (hasRecentlyMoved()) {
                    <span
                      class="territory-alert-badge territory-alert-badge--moved"
                      data-testid="territory-alert-badge"
                      title="Essa pessoa se mudou"
                    >
                      Mudou
                    </span>
                  }
                  @if (hasRecentlyRevisit()) {
                    <span
                      class="territory-alert-badge territory-alert-badge--revisit"
                      data-testid="territory-alert-badge"
                      title="Essa pessoa foi marcada como revisita recentemente"
                    >
                      Revisita
                    </span>
                  }
                  @if (hasRecentlyAskedToStopVisiting()) {
                    <span
                      class="territory-alert-badge territory-alert-badge--stop-visiting"
                      data-testid="territory-alert-badge"
                      title="Essa pessoa disse que não quer ser visitada por uma Testemunha de Jeová"
                    >
                      Não quer visitas
                    </span>
                  }
                  @if (isBibleStudent()) {
                    <span
                      class="territory-alert-badge territory-alert-badge--bible-student"
                      data-testid="territory-alert-badge"
                      title="Essa pessoa é um estudante da Bíblia"
                    >
                      Estudante
                    </span>
                  }
                </div>
              }
            </div>
          }
        </div>
        @if (territory().lastVisit) {
          <div class="territory-list-item__last-visit">
            <span class="territory-list-item__last-visit-label">
              Última visita: {{ territory().lastVisit | date: 'dd/MM/yyyy' }}
            </span>
            @if (lastVisitOutcome() !== undefined) {
              <lib-icon
                class="territory-list-item__last-visit-icon"
                [ngClass]="{
                  '-mt-0.5': lastVisitOutcome() === VisitOutcomeEnum.NOT_ANSWERED,
                  '-mt-1.5': lastVisitOutcome() !== VisitOutcomeEnum.NOT_ANSWERED,
                }"
                [icon]="lastVisitOutcome()! | visitOutcomeToIcon"
                [fillColor]="iconColor"
              />
            }
          </div>
        }
      </div>
      <!-- RIGHT SIDE MENU -->
      <div class="territory-list-item__menu-button">
        <button lib-icon-button [cdkMenuTriggerFor]="menu" type="button" data-testid="territory-item-menu">
          <lib-icon [fillColor]="greyButtonColor" icon="menu-dot-vertical-filled"></lib-icon>
        </button>

        <ng-template #menu>
          <menu class="menu" cdkMenu>
            <li
              class="menu__item"
              cdkMenuItem
              (cdkMenuItemTriggered)="edit.emit(territory())"
              *libAuthorize="EDIT_ALLOWED"
            >
              <button lib-icon-button type="button">
                <lib-icon [fillColor]="greyButtonColor" icon="pencil-lined"></lib-icon>
              </button>
              <span>Editar</span>
            </li>
            <li class="menu__item" cdkMenuItem (cdkMenuItemTriggered)="history.emit(territory())">
              <button lib-icon-button type="button" data-testid="territory-history-button">
                <lib-icon [fillColor]="greyButtonColor" icon="time-17"></lib-icon>
              </button>
              <span>Histórico</span>
            </li>
            <!-- ALERTS -->
            <ng-container *libAuthorize="EDIT_ALLOWED">
              <!-- SEPARATOR -->
              @if (hasAlerts()) {
                <hr class="menu__separator" />
              }
              <!-- MOVED ALERT -->
              @if (hasRecentlyMoved()) {
                <li class="menu__item" cdkMenuItem (cdkMenuItemTriggered)="resolveMove.emit(territory())">
                  <button lib-icon-button type="button">
                    <lib-icon
                      [fillColor]="greyButtonColor"
                      [icon]="VisitOutcomeEnum.MOVED | visitOutcomeToIcon"
                    ></lib-icon>
                  </button>
                  <span>Mudou</span>
                </li>
              }
              <!-- REVISIT ALERT -->
              @if (hasRecentlyRevisit()) {
                <li class="menu__item" cdkMenuItem (cdkMenuItemTriggered)="resolveRevisit.emit(territory())">
                  <button lib-icon-button type="button">
                    <lib-icon
                      [fillColor]="greyButtonColor"
                      [icon]="VisitOutcomeEnum.REVISIT | visitOutcomeToIcon"
                    ></lib-icon>
                  </button>
                  <span>Revisita</span>
                </li>
              }
              <!-- STOP VISITING ALERT -->
              @if (hasRecentlyAskedToStopVisiting()) {
                <li class="menu__item" cdkMenuItem (cdkMenuItemTriggered)="resolveStopVisiting.emit(territory())">
                  <button lib-icon-button type="button">
                    <lib-icon
                      [fillColor]="greyButtonColor"
                      [icon]="VisitOutcomeEnum.ASKED_TO_NOT_VISIT_AGAIN | visitOutcomeToIcon"
                    ></lib-icon>
                  </button>
                  <span>Não Visitar</span>
                </li>
              }
            </ng-container>
            <!-- SEPARATOR -->
            <hr class="menu__separator" *libAuthorize="EDIT_ALLOWED" />
            <li
              class="menu__item"
              cdkMenuItem
              (cdkMenuItemTriggered)="remove.emit(territory().id)"
              *libAuthorize="EDIT_ALLOWED"
            >
              <button lib-icon-button cdkMenuItem type="button">
                <lib-icon [fillColor]="deleteButtonColor" icon="trash-can-lined"></lib-icon>
              </button>
              <span class="text-red-500">Apagar</span>
            </li>
          </menu>
        </ng-template>

        <button
          lib-icon-button
          type="button"
          data-testid="territory-expand"
          [attr.aria-expanded]="isExpanded()"
          [title]="isExpanded() ? 'Ocultar detalhes' : 'Mostrar detalhes'"
          (click)="handleToggleExpand()"
        >
          <span class="chevron" [class.chevron--up]="isExpanded()"></span>
        </button>
      </div>

      <kingdom-apps-territory-details
        class="territory-list-item__details"
        [territory]="territory()"
        [expanded]="isExpanded()"
        [(editingNote)]="isEditingNote"
        (historyRequested)="history.emit(territory())"
      />
    </div>
  `,
  imports: [
    IconComponent,
    CdkMenuItem,
    AuthorizeDirective,
    VisitOutcomeToIconPipe,
    IconButtonComponent,
    CdkMenu,
    CdkMenuTrigger,
    NgClass,
    DatePipe,
    TerritoryDetailsComponent,
  ],
})
export class TerritoryListItemComponent {
  protected readonly EDIT_ALLOWED = EDIT_ALLOWED;
  protected readonly VisitOutcomeEnum = VisitOutcomeEnum;

  public greyButtonColor = 'currentColor';
  public deleteButtonColor = red400;
  public iconColor = 'currentColor';

  territory = input.required<Territory>();

  /** Appends the city to the address, for when the list holds territories of every city. */
  showCity = input(false);

  protected readonly isExpanded = signal(false);
  protected readonly isEditingNote = signal(false);

  icon = computed<Icons>(() => mapTerritoryIcon(this.territory().icon));
  isIconLarge = computed(() => isIconLarge(this.icon()));

  hasRecentlyMoved = computed(() => TerritoryAlertsBO.hasRecentlyMoved(this.territory()));
  hasRecentlyRevisit = computed(() => TerritoryAlertsBO.hasRecentRevisit(this.territory()));
  hasRecentlyAskedToStopVisiting = computed(() => TerritoryAlertsBO.hasRecentlyAskedToStopVisiting(this.territory()));
  isBibleStudent = computed(() => TerritoryAlertsBO.isBibleStudent(this.territory()));

  hasAlerts = computed(
    () => this.hasRecentlyMoved() || this.hasRecentlyRevisit() || this.hasRecentlyAskedToStopVisiting(),
  );
  hasBadges = computed(() => this.hasAlerts() || this.isBibleStudent());

  lastVisitOutcome = computed(() => {
    const recentHistory = this.territory().recentHistory;

    return recentHistory?.length ? recentHistory[recentHistory.length - 1].visitOutcome : undefined;
  });

  edit = output<Territory>();

  history = output<Territory>();

  remove = output<string>();

  resolveMove = output<Territory>();

  resolveRevisit = output<Territory>();

  resolveStopVisiting = output<Territory>();

  protected handleToggleExpand() {
    this.isExpanded.update((expanded) => !expanded);

    if (!this.isExpanded()) {
      this.isEditingNote.set(false);
    }
  }

  /** Keeps presses on inner buttons and fields out of the card's drag gesture. */
  protected handlePressStart(event: Event) {
    if ((event.target as HTMLElement | null)?.closest('button, textarea, input')) {
      event.stopPropagation();
    }
  }

  /** Suppresses the browser long-press menu on the card while leaving fields and buttons untouched. */
  protected handleContextMenu(event: MouseEvent) {
    if (!(event.target as HTMLElement | null)?.closest('button, textarea, input')) {
      event.preventDefault();
    }
  }
}
