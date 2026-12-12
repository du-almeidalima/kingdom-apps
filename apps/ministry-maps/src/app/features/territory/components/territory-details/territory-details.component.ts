import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import { IconComponent } from '@kingdom-apps/common-ui';

import { Territory } from '../../../../../models/territory';
import { TerritoryPersonalNoteComponent } from '../territory-personal-note/territory-personal-note.component';

/** Expandable details of a Territory: its Personal Note, optional Histórico de visitas and optional Reenviar row. */
@Component({
  selector: 'kingdom-apps-territory-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./territory-details.component.scss'],
  host: {
    '[class.territory-details--expanded]': 'expanded()',
  },
  template: `
    <!-- Deferring the note component also defers reading the notebook in TerritoryNotesBO until first expanded. -->
    @defer (when expanded(); prefetch on idle) {
      <kingdom-apps-territory-personal-note
        class="territory-details__row"
        [territoryId]="territory().id"
        [testIdPrefix]="testIdPrefix()"
        [(editingNote)]="editingNote"
      />
    }
    @if (territory().recentHistory?.length) {
      <button
        type="button"
        class="territory-details__row"
        [attr.data-testid]="testIdPrefix() + '-history'"
        (click)="historyRequested.emit()"
      >
        <lib-icon class="territory-details__icon" icon="time-17" />
        <span class="t-body2">Histórico de visitas</span>
        <span class="chevron chevron--right"></span>
      </button>
    }
    @if (canResend()) {
      <button
        type="button"
        class="territory-details__row"
        [attr.data-testid]="testIdPrefix() + '-resend'"
        (click)="resendRequested.emit()"
      >
        <lib-icon class="territory-details__icon" icon="paper-plane-2" />
        <span class="t-body2">Reenviar</span>
        <span class="chevron chevron--right"></span>
      </button>
    }
  `,
  imports: [IconComponent, TerritoryPersonalNoteComponent],
})
export class TerritoryDetailsComponent {
  territory = input.required<Territory>();
  expanded = input(false);
  testIdPrefix = input('territory');
  canResend = input(false);
  editingNote = model(false);
  historyRequested = output();
  resendRequested = output();
}
