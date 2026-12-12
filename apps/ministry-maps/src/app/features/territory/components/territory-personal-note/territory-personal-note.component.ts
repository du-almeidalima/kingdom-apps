import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { IconButtonComponent, IconComponent, InputComponent } from '@kingdom-apps/common-ui';
import { debounceTime } from 'rxjs';

import { AUTOSAVE_DEBOUNCE_MS } from '../../../../shared/constants';
import { TerritoryNotesBO } from '../../bo/territory-notes/territory-notes.bo';

export const EMPTY_PERSONAL_NOTE_PLACEHOLDER = 'Adicione uma nota pessoal sobre este território.';

/**
 * Personal Note row shared by Territory row details, `/profile/notes` and `/work` items. Injects `TerritoryNotesBO` on
 * creation, so callers that defer it also defer reading the notebook from the device.
 */
@Component({
  selector: 'kingdom-apps-territory-personal-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./territory-personal-note.component.scss'],
  host: {
    '[attr.data-testid]': 'testIdPrefix() + "-note"',
  },
  template: `
    <lib-icon class="territory-personal-note__icon" icon="note-2" />
    @if (editingNote()) {
      <textarea
        #noteInput
        lib-input
        class="territory-personal-note__note-input"
        aria-label="Minhas notas"
        [attr.data-testid]="testIdPrefix() + '-note-input'"
        [formControl]="noteControl"
      ></textarea>
    } @else {
      <!-- textContent binding avoids template whitespace inside pre-line text. -->
      <p
        class="territory-personal-note__text t-caption"
        [attr.data-testid]="testIdPrefix() + '-note-text'"
        [class.territory-personal-note__text--placeholder]="!personalNote()"
        [attr.title]="personalNote()?.text || null"
        [textContent]="personalNote()?.text || placeholder"
      ></p>
    }
    <button
      lib-icon-button
      type="button"
      class="territory-personal-note__note-edit"
      [attr.data-testid]="testIdPrefix() + '-note-edit'"
      [title]="editingNote() ? 'Concluir edição' : 'Editar nota'"
      (click)="handleToggleNoteEdit()"
    >
      <lib-icon icon="pencil-lined" />
    </button>
  `,
  imports: [IconButtonComponent, IconComponent, InputComponent, ReactiveFormsModule],
})
export class TerritoryPersonalNoteComponent {
  private readonly notesBO = inject(TerritoryNotesBO);
  private readonly injector = inject(Injector);
  private readonly noteInput = viewChild('noteInput', { read: ElementRef<HTMLTextAreaElement> });

  protected readonly placeholder = EMPTY_PERSONAL_NOTE_PLACEHOLDER;
  protected readonly personalNote = computed(() => this.notesBO.getNote(this.territoryId()));
  protected readonly noteControl = new FormControl('', { nonNullable: true });

  territoryId = input.required<string>();
  testIdPrefix = input('territory');
  editingNote = model(false);

  constructor() {
    this.noteControl.valueChanges
      .pipe(debounceTime(AUTOSAVE_DEBOUNCE_MS), takeUntilDestroyed())
      .subscribe((text) => this.notesBO.saveNote(this.territoryId(), text));
  }

  protected handleToggleNoteEdit() {
    this.editingNote.update((editing) => !editing);

    if (this.editingNote()) {
      this.noteControl.setValue(this.personalNote()?.text ?? '', { emitEvent: false });

      afterNextRender(() => this.noteInput()?.nativeElement.focus(), { injector: this.injector });
    }
  }
}
