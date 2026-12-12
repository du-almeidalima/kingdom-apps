import { Dialog } from '@angular/cdk/dialog';
import { ReactiveFormsModule } from '@angular/forms';
import { DeferBlockState } from '@angular/core/testing';
import { MockBuilder, MockInstance, MockRender, ngMocks } from 'ng-mocks';

import { TerritoryCheckboxComponent } from './territory-checkbox.component';
import {
  organizerUserStateServiceMock,
  territoryMockBuilder,
  TerritoryNoteRepositoryMock,
  TerritoryRepositoryMock,
} from '../../../../../test/mocks';
import { TerritoryVisitHistory } from '../../../../../models/territory-visit-history';
import { VisitOutcomeEnum } from '../../../../../models/enums/visit-outcome';
import { HistoryDialogComponent } from '../../../../shared/components/dialogs';
import openGoogleMapsHandler from '../../../../shared/utils/open-google-maps';
import { TerritoryNoteRepository } from '../../../../repositories/territory-note.repository';
import { TerritoryRepository } from '../../../../repositories/territories.repository';
import { UserStateService } from '../../../../state/user.state.service';
import { TerritoryNotesBO } from '../../bo/territory-notes/territory-notes.bo';
import { TerritoryDetailsComponent } from '../territory-details/territory-details.component';
import { TerritoryPersonalNoteComponent } from '../territory-personal-note/territory-personal-note.component';

const renderDeferredNote = async (fixture: ReturnType<typeof MockRender<TerritoryCheckboxComponent>>) => {
  fixture.detectChanges();
  for (const block of await fixture.getDeferBlocks()) {
    await block.render(DeferBlockState.Complete);
  }
  fixture.detectChanges();
};

jest.mock('../../../../shared/utils/open-google-maps', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const historyEntry = (partial: Partial<TerritoryVisitHistory> = {}): TerritoryVisitHistory => ({
  id: 'HISTORY-1',
  visitOutcome: VisitOutcomeEnum.SPOKE,
  isRevisit: false,
  date: new Date(2024, 0, 10),
  ...partial,
});

describe('TerritoryCheckboxComponent', () => {
  let fixture: ReturnType<typeof MockRender<TerritoryCheckboxComponent>>;
  let component: TerritoryCheckboxComponent;

  MockInstance.scope();

  const render = (territoryOverrides: Parameters<typeof territoryMockBuilder>[0] = {}) => {
    fixture = MockRender(TerritoryCheckboxComponent, { territory: territoryMockBuilder(territoryOverrides) });
    component = fixture.point.componentInstance as TerritoryCheckboxComponent;
    return fixture;
  };

  beforeEach(() => {
    jest.mocked(openGoogleMapsHandler).mockReset();
    return MockBuilder(TerritoryCheckboxComponent)
      .keep(TerritoryDetailsComponent)
      .keep(TerritoryPersonalNoteComponent)
      .keep(ReactiveFormsModule)
      .provide({ provide: TerritoryNoteRepository, useClass: TerritoryNoteRepositoryMock })
      .provide({ provide: TerritoryRepository, useClass: TerritoryRepositoryMock })
      .provide({ provide: UserStateService, useValue: organizerUserStateServiceMock });
  });

  it('renders the territory address and note', () => {
    const fixture = render({ address: 'Main Street 1', note: 'blue house' });

    expect(ngMocks.formatText(fixture)).toContain('Main Street 1');
    expect(ngMocks.formatText(fixture)).toContain('blue house');
  });

  describe('alert badges', () => {
    it.each([
      [
        'revisit',
        { recentHistory: [historyEntry({ isRevisit: true })] },
        '.territory-alert-badge--revisit',
        'Revisita',
      ],
      [
        'moved',
        { recentHistory: [historyEntry({ visitOutcome: VisitOutcomeEnum.MOVED })] },
        '.territory-alert-badge--moved',
        'Mudou',
      ],
      [
        'asked to stop visiting',
        {
          recentHistory: [historyEntry({ visitOutcome: VisitOutcomeEnum.ASKED_TO_NOT_VISIT_AGAIN, date: new Date() })],
        },
        '.territory-alert-badge--stop-visiting',
        'Não quer visitas',
      ],
      ['bible student', { isBibleStudent: true }, '.territory-alert-badge--bible-student', 'Estudante'],
    ])('renders the %s badge', (_desc, overrides, badgeClass, badgeText) => {
      const fixture = render(overrides as Parameters<typeof territoryMockBuilder>[0]);

      const badge = ngMocks.find(fixture, badgeClass);
      expect(ngMocks.formatText(badge)).toContain(badgeText);
    });

    it('renders no badges for a plain territory', () => {
      const fixture = render({ recentHistory: [] });

      expect(ngMocks.findAll(fixture, '.territory-alert-badge')).toHaveLength(0);
    });
  });

  describe('ControlValueAccessor contract', () => {
    it('writeValue selects the checkbox and updates the indicator', () => {
      render();

      expect(component.statusClass()).toContain('default');

      component.writeValue(true);
      fixture.detectChanges();

      expect(component.value()).toBe(true);
      expect(component.statusClass()).toContain('selected');
    });

    it('setDisabledState disables the control and switches the indicator', () => {
      render();

      component.setDisabledState(true);
      fixture.detectChanges();

      expect(component.statusClass()).toContain('disabled');
    });

    it('setValue propagates the value through onChange and onTouched', () => {
      render();
      const onChange = jest.fn();
      const onTouched = jest.fn();
      component.registerOnChange(onChange);
      component.registerOnTouched(onTouched);

      component.setValue(true);

      expect(component.value()).toBe(true);
      expect(onChange).toHaveBeenCalledWith(true);
      expect(onTouched).toHaveBeenCalled();
    });

    it('setValue is a no-op while disabled', () => {
      render();
      const onChange = jest.fn();
      component.registerOnChange(onChange);
      component.setDisabledState(true);

      component.setValue(true);

      expect(component.value()).toBe(false);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('toggling the underlying checkbox input propagates through the CVA callbacks', () => {
      render();
      const onChange = jest.fn();
      component.registerOnChange(onChange);

      const input = ngMocks.find(fixture, 'input[type="checkbox"]').nativeElement as HTMLInputElement;
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));

      expect(onChange).toHaveBeenCalledWith(true);
    });
  });

  describe('card and details interactions', () => {
    it('disables the native checkbox and never emits resendRequested when an assigned card body is clicked', () => {
      render();
      const emitter = jest.fn();
      component.resendRequested.subscribe(emitter);
      component.writeValue(true);
      component.setDisabledState(true);
      fixture.detectChanges();

      const input = ngMocks.find(fixture, 'input[type="checkbox"]').nativeElement as HTMLInputElement;
      expect(input.disabled).toBe(true);

      (ngMocks.find(fixture, '.territory-checkbox__title').nativeElement as HTMLElement).click();
      expect(component.value()).toBe(true);
      expect(input.checked).toBe(true);
      expect(emitter).not.toHaveBeenCalled();
    });

    it('emits resendRequested only from the expanded Reenviar row, not from note text, editor or card body', async () => {
      render({ recentHistory: [historyEntry()] });
      const emitter = jest.fn();
      component.resendRequested.subscribe(emitter);

      // Enabled rows never show the Reenviar action.
      expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-resend"]')).toHaveLength(0);

      component.writeValue(true);
      component.setDisabledState(true);
      fixture.detectChanges();

      (ngMocks.find(fixture, '[data-testid="assign-territory-expand"]').nativeElement as HTMLElement).click();
      fixture.detectChanges();
      await renderDeferredNote(fixture);

      const resendRow = ngMocks.find(fixture, '[data-testid="assign-territory-resend"]').nativeElement as HTMLElement;
      expect(resendRow.textContent).toContain('Reenviar');

      (ngMocks.find(fixture, '.territory-personal-note__text').nativeElement as HTMLElement).click();
      (ngMocks.find(fixture, '.territory-checkbox__title').nativeElement as HTMLElement).click();
      expect(emitter).not.toHaveBeenCalled();
      expect(component.value()).toBe(true);

      (ngMocks.find(fixture, '[data-testid="assign-territory-note-edit"]').nativeElement as HTMLElement).click();
      fixture.detectChanges();
      (ngMocks.find(fixture, '[data-testid="assign-territory-note-input"]').nativeElement as HTMLElement).click();
      expect(emitter).not.toHaveBeenCalled();
      expect(component.value()).toBe(true);

      (ngMocks.find(fixture, '[data-testid="assign-territory-history"]').nativeElement as HTMLElement).click();
      expect(emitter).not.toHaveBeenCalled();

      resendRow.click();
      expect(emitter).toHaveBeenCalledTimes(1);
    });

    it('toggles selection from read-only note text via native label activation, but not from the editor', async () => {
      render({ recentHistory: [] });
      const onChange = jest.fn();
      component.registerOnChange(onChange);

      (ngMocks.find(fixture, '[data-testid="assign-territory-expand"]').nativeElement as HTMLElement).click();
      fixture.detectChanges();
      await renderDeferredNote(fixture);
      expect(onChange).not.toHaveBeenCalled();

      const noteText = ngMocks.find(fixture, '.territory-personal-note__text').nativeElement as HTMLElement;
      noteText.click();
      expect(component.value()).toBe(true);
      expect(onChange).toHaveBeenCalledWith(true);

      noteText.click();
      expect(component.value()).toBe(false);
      expect(onChange).toHaveBeenLastCalledWith(false);
      expect(onChange).toHaveBeenCalledTimes(2);

      (ngMocks.find(fixture, '[data-testid="assign-territory-note-edit"]').nativeElement as HTMLElement).click();
      fixture.detectChanges();
      (ngMocks.find(fixture, '[data-testid="assign-territory-note-input"]').nativeElement as HTMLElement).click();

      expect(component.value()).toBe(false);
      expect(onChange).toHaveBeenCalledTimes(2);
    });
  });

  describe('action buttons', () => {
    it('opens Google Maps for a territory with a maps link', () => {
      const withLink = render({ mapsLink: 'https://maps.app.goo.gl/xyz' });

      ngMocks.click(ngMocks.find(withLink, '.territory-checkbox__buttons-container button'));

      expect(openGoogleMapsHandler).toHaveBeenCalledWith('https://maps.app.goo.gl/xyz', component.territory());
    });

    it('hides the maps button when there is no maps link', () => {
      const withoutLink = render({ mapsLink: undefined });

      // only the chevron remains
      expect(ngMocks.findAll(withoutLink, '.territory-checkbox__buttons-container button')).toHaveLength(1);
    });

    it('always shows the chevron even without a note or visits', () => {
      const fixture = render({ recentHistory: [] });

      expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-expand"]')).toHaveLength(1);
    });
  });

  describe('row details', () => {
    it('shows the personal note and the history row once expanded', async () => {
      MockInstance(TerritoryNotesBO, 'getNote', () => ({
        territoryId: 'T1',
        text: 'Portão verde',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }));
      const fixture = render({ recentHistory: [historyEntry()] });
      expect(ngMocks.findAll(fixture, TerritoryPersonalNoteComponent)).toHaveLength(0);

      ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-expand"]'));
      fixture.detectChanges();
      await renderDeferredNote(fixture);

      expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="assign-territory-note"]'))).toContain(
        'Portão verde',
      );
      expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="assign-territory-history"]'))).toContain(
        'Histórico de visitas',
      );
    });

    it('shows no history row for a territory without visits', async () => {
      const fixture = render({ recentHistory: [] });
      ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-expand"]'));
      fixture.detectChanges();
      await renderDeferredNote(fixture);

      expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="assign-territory-note"]'))).toContain(
        'Adicione uma nota pessoal sobre este território.',
      );
      expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-history"]')).toHaveLength(0);
    });

    it('expands and collapses the details', () => {
      const fixture = render({ recentHistory: [historyEntry()] });
      const isExpanded = () =>
        ngMocks.find(fixture, '[data-testid="assign-territory-expand"]').nativeElement.getAttribute('aria-expanded') ===
        'true';

      expect(isExpanded()).toBe(false);

      ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-expand"]'));
      fixture.detectChanges();

      expect(isExpanded()).toBe(true);
    });

    it('opens the history dialog with the recent history reversed', () => {
      const fixture = render({ recentHistory: [historyEntry({ id: 'H1' }), historyEntry({ id: 'H2' })] });
      const dialog = ngMocks.get(Dialog) as jest.Mocked<Dialog>;

      ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-history"]'));

      expect(dialog.open).toHaveBeenCalledWith(HistoryDialogComponent, {
        data: [expect.objectContaining({ id: 'H2' }), expect.objectContaining({ id: 'H1' })],
      });
    });

    it('does not select the territory when expanded', () => {
      const fixture = render({ recentHistory: [historyEntry()] });
      const onChange = jest.fn();
      component.registerOnChange(onChange);

      ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-expand"]'));

      expect(onChange).not.toHaveBeenCalled();
    });
  });
});

describe('TerritoryCheckboxComponent note editing', () => {
  const renderWithNote = (text: string) => {
    const fixture = MockRender(TerritoryCheckboxComponent, { territory: territoryMockBuilder({}) });
    ngMocks.get(TerritoryNotesBO).saveNote(fixture.point.componentInstance.territory().id, text);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() =>
    MockBuilder(TerritoryCheckboxComponent)
      .keep(TerritoryDetailsComponent)
      .keep(TerritoryPersonalNoteComponent)
      .keep(TerritoryNotesBO)
      .keep(ReactiveFormsModule)
      .provide({ provide: TerritoryNoteRepository, useClass: TerritoryNoteRepositoryMock })
      .provide({ provide: TerritoryRepository, useClass: TerritoryRepositoryMock })
      .provide({ provide: UserStateService, useValue: organizerUserStateServiceMock }),
  );

  it('lets the publisher write a Personal Note from an expanded row that has none', async () => {
    const fixture = MockRender(TerritoryCheckboxComponent, { territory: territoryMockBuilder({ recentHistory: [] }) });

    ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-expand"]'));
    fixture.detectChanges();
    await renderDeferredNote(fixture);

    ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-note-edit"]'));
    fixture.detectChanges();

    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-note-input"]')).toHaveLength(1);
  });

  it('leaves the editor when the section is collapsed', async () => {
    const fixture = renderWithNote('Portão verde');
    ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-expand"]'));
    fixture.detectChanges();
    await renderDeferredNote(fixture);

    ngMocks.click(ngMocks.find(fixture, '[data-testid="assign-territory-note-edit"]'));
    fixture.detectChanges();
    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-note-input"]')).toHaveLength(1);

    const chevron = () => ngMocks.find(fixture, '[data-testid="assign-territory-expand"]');
    ngMocks.click(chevron());
    fixture.detectChanges();
    ngMocks.click(chevron());
    fixture.detectChanges();

    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-note-input"]')).toHaveLength(0);
    expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="assign-territory-note"]'))).toContain(
      'Portão verde',
    );
  });
});
