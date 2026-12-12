import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ButtonComponent, DialogComponent, DialogFooterComponent, IconComponent } from '@kingdom-apps/common-ui';

import { VisitOutcomeToIconPipe } from '../../../pipes/visit-outcome-to-icon/visit-outcome-to-icon.pipe';
import { DatePipe } from '@angular/common';
import { TerritoryVisitHistory } from '../../../../../models/territory-visit-history';

@Component({
  selector: 'kingdom-apps-history-dialog',
  styleUrls: ['./history-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lib-dialog title="Histórico de Visitas" data-testid="history-dialog">
      @for (history of data; track history.id) {
        <div class="history-dialog__row" data-testid="history-dialog-row">
          <lib-icon
            class="history-dialog__icon"
            [icon]="history.visitOutcome | visitOutcomeToIcon"
            [fillColor]="iconColor"
          ></lib-icon>
          <div class="history-dialog__content">
            <h3 class="history-dialog__title">{{ history.name || 'Sem nome' }}</h3>
            <span class="history-dialog__subtitle">{{ history.date | date }}</span>
          </div>
          @if (history.isRevisit) {
            <span
              class="territory-alert-badge territory-alert-badge--revisit"
              title="Essa pessoa foi marcada como revisita recentemente"
            >
              Revisita
            </span>
          }
        </div>
      }
      <lib-dialog-footer class="sticky bottom-0 left-0 right-0">
        <div class="flex justify-end gap-4">
          <button
            lib-button
            btnType="primary"
            type="submit"
            form="work-item-complete"
            data-testid="history-dialog-close"
            (click)="handleCancel()"
          >
            Fechar
          </button>
        </div>
      </lib-dialog-footer>
    </lib-dialog>
  `,
  imports: [VisitOutcomeToIconPipe, IconComponent, DialogComponent, DialogFooterComponent, DatePipe, ButtonComponent],
})
export class HistoryDialogComponent {
  private readonly dialogRef = inject(DialogRef);
  readonly data = inject<TerritoryVisitHistory[]>(DIALOG_DATA);

  public iconColor = 'currentColor';

  // TODO: Refactor the basic dialog logic into a base class
  handleCancel() {
    this.dialogRef.close();
  }
}
