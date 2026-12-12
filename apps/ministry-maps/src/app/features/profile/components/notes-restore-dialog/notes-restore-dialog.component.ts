import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  ButtonComponent,
  DialogCloseDirective,
  DialogComponent,
  DialogFooterComponent,
} from '@kingdom-apps/common-ui';

import { TerritoryNotesSummary } from '../../../territory/bo/territory-notes/territory-notes.bo';

export type NotesRestoreDialogData = {
  local: TerritoryNotesSummary;
  backup: TerritoryNotesSummary;
};

@Component({
  selector: 'kingdom-apps-notes-restore-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lib-dialog title="Restaurar notas" data-testid="notes-restore-dialog">
      <p class="t-body1 mb-5">As notas deste aparelho serão substituídas pelas do arquivo.</p>
      <dl class="m-0">
        <dt class="t-caption">Neste aparelho</dt>
        <dd class="t-body2 mb-4" data-testid="notes-restore-local">{{ describe(data.local) }}</dd>
        <dt class="t-caption">No arquivo</dt>
        <dd class="t-body2" data-testid="notes-restore-backup">{{ describe(data.backup) }}</dd>
      </dl>
      <lib-dialog-footer>
        <div class="flex justify-end gap-4">
          <button lib-button libDialogClose data-testid="notes-restore-cancel">Cancelar</button>
          <button
            lib-button
            btnType="primary"
            data-testid="notes-restore-confirm"
            (click)="dialogRef.close(true)"
          >
            Substituir notas
          </button>
        </div>
      </lib-dialog-footer>
    </lib-dialog>
  `,
  imports: [DialogComponent, DialogFooterComponent, DialogCloseDirective, ButtonComponent],
})
export class NotesRestoreDialogComponent {
  protected readonly dialogRef = inject(DialogRef);
  readonly data = inject<NotesRestoreDialogData>(DIALOG_DATA);

  protected describe(summary: TerritoryNotesSummary): string {
    if (!summary.count || !summary.lastUpdatedAt) {
      return 'Nenhuma nota';
    }

    const notes = summary.count === 1 ? '1 nota' : `${summary.count} notas`;
    const lastUpdatedAt = new Date(summary.lastUpdatedAt).toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    });

    return `${notes} · última alteração em ${lastUpdatedAt}`;
  }
}
