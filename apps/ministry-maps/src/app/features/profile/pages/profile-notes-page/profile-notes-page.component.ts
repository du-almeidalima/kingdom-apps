import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { IconButtonComponent, IconComponent, ToasterService } from '@kingdom-apps/common-ui';
import { finalize, tap } from 'rxjs';

import { Territory } from '../../../../../models/territory';
import mapTerritoryIcon from '../../../../shared/utils/territory-icon-mapper';
import openGoogleMapsHandler from '../../../../shared/utils/open-google-maps';
import { shareOrDownloadFile } from '../../../../shared/utils/save-file';
import {
  summarizeNotes,
  TERRITORY_NOTES_BACKUP_EXTENSION,
  TerritoryNoteBackup,
  TerritoryNotesBO,
} from '../../../territory/bo/territory-notes/territory-notes.bo';
import { TerritoryPersonalNoteComponent } from '../../../territory/components/territory-personal-note/territory-personal-note.component';
import {
  NotesRestoreDialogComponent,
  NotesRestoreDialogData,
} from '../../components/notes-restore-dialog/notes-restore-dialog.component';

/** File Handling API, still missing from the DOM typings. */
type LaunchedFileHandle = { getFile(): Promise<File> };
type LaunchParams = { files?: LaunchedFileHandle[] };
type LaunchQueue = { setConsumer(consumer: (launchParams: LaunchParams) => void): void };

const INVALID_BACKUP_MESSAGE = 'Arquivo de backup inválido.';

@Component({
  selector: 'kingdom-apps-profile-notes-page',
  templateUrl: './profile-notes-page.component.html',
  styleUrls: ['./profile-notes-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconButtonComponent, IconComponent, TerritoryPersonalNoteComponent],
})
export class ProfileNotesPageComponent implements OnInit {
  private readonly notesBO = inject(TerritoryNotesBO);
  private readonly dialog = inject(Dialog);
  private readonly toaster = inject(ToasterService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly requestedTerritoryIds = new Set<string>();
  private readonly territoryIds = signal<string[]>([]);
  private readonly territoriesById = signal<ReadonlyMap<string, Territory>>(new Map());
  private readonly resolvedTerritoryIds = signal<ReadonlySet<string>>(new Set());

  protected readonly mapTerritoryIcon = mapTerritoryIcon;
  // application/octet-stream maps to public.data on iOS, which otherwise drops unknown extensions like .mmnotes.
  protected readonly acceptedFileTypes = `${TERRITORY_NOTES_BACKUP_EXTENSION},.txt,text/plain,application/octet-stream`;
  protected readonly entries = computed(() =>
    this.territoryIds().map((territoryId) => ({
      territoryId,
      territory: this.territoriesById().get(territoryId),
      isLoading: !this.resolvedTerritoryIds().has(territoryId),
    })),
  );

  ngOnInit(): void {
    this.showNotebookNotes();
    this.consumeLaunchedFile();
  }

  protected async handleBackup(): Promise<void> {
    const { blob, fileName } = this.notesBO.createBackup();

    await shareOrDownloadFile(blob, {
      fileName,
      // Chromium's Web Share allowlist rejects .mmnotes and .json but accepts .txt; parseBackup reads either.
      shareAlternatives: [{ fileName: fileName.replace(TERRITORY_NOTES_BACKUP_EXTENSION, '.txt'), type: 'text/plain' }],
    });
  }

  protected async handleFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Clears the input so picking the same file again still fires a change event.
    input.value = '';

    if (file) {
      await this.previewRestore(file);
    }
  }

  protected handleOpenMaps(territory: Territory): void {
    if (territory.mapsLink) {
      openGoogleMapsHandler(territory.mapsLink, territory);
    }
  }

  /** Keeps card order and open editors untouched while a note is edited; emptying removes the note itself. */
  private showNotebookNotes(): void {
    const ids = this.notesBO.notes().map((note) => note.territoryId);

    this.territoryIds.set(ids);
    this.loadTerritories(ids);
  }

  private loadTerritories(ids: string[]): void {
    const missingIds = ids.filter((id) => !this.requestedTerritoryIds.has(id));

    if (!missingIds.length) {
      return;
    }

    missingIds.forEach((id) => this.requestedTerritoryIds.add(id));

    this.notesBO
      .loadNoteTerritories(missingIds)
      .pipe(
        tap((territories) =>
          this.territoriesById.update(
            (current) => new Map([...current, ...territories.map((t) => [t.id, t] as const)]),
          ),
        ),
        finalize(() => this.resolvedTerritoryIds.update((current) => new Set([...current, ...missingIds]))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  /** Opens the restore dialog straight away when the app was launched by opening a backup file. */
  private consumeLaunchedFile(): void {
    const launchQueue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue;

    launchQueue?.setConsumer((launchParams) => {
      launchParams.files?.[0]?.getFile().then((file) => this.previewRestore(file));
    });
  }

  private async previewRestore(file: File): Promise<void> {
    let backup: TerritoryNoteBackup;

    try {
      backup = this.notesBO.parseBackup(await file.text());
    } catch {
      this.toaster.error(INVALID_BACKUP_MESSAGE);
      return;
    }

    this.dialog
      .open<boolean, NotesRestoreDialogData>(NotesRestoreDialogComponent, {
        data: { local: summarizeNotes(this.notesBO.notes()), backup: summarizeNotes(backup.notes) },
      })
      .closed.subscribe((confirmed) => {
        if (!confirmed) {
          return;
        }

        this.notesBO.restore(backup);
        this.showNotebookNotes();
        this.toaster.success('Notas restauradas com sucesso.');
      });
  }
}
