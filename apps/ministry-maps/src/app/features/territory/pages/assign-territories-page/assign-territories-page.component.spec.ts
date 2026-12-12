import { AssignTerritoriesPageComponent } from './assign-territories-page.component';
import { MockBuilder, MockInstance, MockRender, ngMocks } from 'ng-mocks';
import { EMPTY, Subject, of, throwError } from 'rxjs';
import { signal } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { ConfirmDialogComponent, ToasterService } from '@kingdom-apps/common-ui';
import { CityLocatorService } from '../../../../shared/services/city-locator/city-locator.service';
import { UserStateService } from '../../../../state/user.state.service';
import { ALL_OPTION } from '../../../../shared/utils/territories-filter-pipe';

import { TerritoryAlertsBO } from '../../bo/territory-alerts/territory-alerts.bo';
import { DesignationsHeaderBO } from '../../bo/designations-header/designations-header.bo';
import { AssignTerritoriesStateService } from '../../state/assign-territories.state.service';
import { AssignTerritoriesDockComponent } from '../../components/assign-territories-dock/assign-territories-dock.component';
import { Designation } from '../../../../../models/designation';
import { DesignationsHeader } from '../../../../../models/designations-header';
import {
  mockTerritory1,
  mockTerritory2,
  designationsHeaderMockBuilder,
  congregationMock,
  userMockBuilder,
  TerritoryRepositoryMock,
} from '../../../../../test/mocks';
import { MOCK_REPOSITORIES_PROVIDERS } from '../../../../../test/mocks/providers/mock-repositories-providers';

const header: DesignationsHeader = designationsHeaderMockBuilder({ id: 'HEADER-1' });

const designationInSession = (designationId: string, territoryIds: string[]): Designation =>
  ({ id: designationId, territories: territoryIds.map((id) => ({ id })) }) as unknown as Designation;

const getBO = () => ngMocks.get(DesignationsHeaderBO) as jest.Mocked<DesignationsHeaderBO>;
const getDialog = () => ngMocks.get(Dialog) as jest.Mocked<Dialog>;
const getToaster = () => ngMocks.get(ToasterService) as jest.Mocked<ToasterService>;

describe('AssignTerritoriesPageComponent', () => {
  let openSpy: jest.SpyInstance;

  MockInstance.scope('case');

  beforeEach(() => {
    openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);

    MockInstance(DesignationsHeaderBO, (instance) => {
      const bo = instance as jest.Mocked<DesignationsHeaderBO>;
      bo.getActiveSessionStream.mockReturnValue(of({ header: null, designations: [] }));
      bo.createDesignation.mockReturnValue(of({ designation: designationInSession('DESIG-1', []), header }));
      bo.closeHeader.mockReturnValue(of(void 0));
    });
    MockInstance(Dialog, (instance) => {
      (instance as jest.Mocked<Dialog>).open.mockReturnValue({ closed: of(false) } as never);
    });

    return (
      MockBuilder(AssignTerritoriesPageComponent, [TerritoryAlertsBO])
        .mock(DesignationsHeaderBO)
        .mock(Dialog)
        .mock(ToasterService)
        .provide(MOCK_REPOSITORIES_PROVIDERS)
        // Real state service (its own spec covers it).
        .provide(AssignTerritoriesStateService)
        .keep(AssignTerritoriesDockComponent)
    );
  });

  afterEach(() => {
    openSpy.mockRestore();
    jest.restoreAllMocks();
  });

  const render = (): {
    fixture: ReturnType<typeof MockRender<AssignTerritoriesPageComponent>>;
    component: AssignTerritoriesPageComponent;
    state: AssignTerritoriesStateService;
  } => {
    const fixture = MockRender(AssignTerritoriesPageComponent);
    const component = fixture.point.componentInstance as AssignTerritoriesPageComponent;

    return { fixture, component, state: component.state };
  };

  const submitDesignation = (component: AssignTerritoriesPageComponent, designationId: string) => {
    getBO().createDesignation.mockReturnValue(of({ designation: designationInSession(designationId, []), header }));

    component.handleTerritoryFormSubmit();
  };

  const resumeWith = (designations: Designation[]) => {
    MockInstance(DesignationsHeaderBO, (instance) => {
      (instance as jest.Mocked<DesignationsHeaderBO>).getActiveSessionStream.mockReturnValue(
        of({ header, designations }),
      );
    });
  };

  it('should create', () => {
    const fixture = MockRender(AssignTerritoriesPageComponent);

    expect(fixture.point.componentInstance).toBeTruthy();
  });

  it('initializes selectedCity from CityLocatorService', () => {
    const { component } = render();

    expect(component.selectedCity()).toBe('City 1');
  });

  it('renders loading spinner and defers territory fetch while locator is loading', () => {
    const getAllByCitiesSpy = jest.spyOn(TerritoryRepositoryMock.prototype, 'getAllByCongregationAndCities');
    const getAllSpy = jest.spyOn(TerritoryRepositoryMock.prototype, 'getAllByCongregation');

    MockInstance(CityLocatorService, () => ({
      isLoading: signal(true),
      resolvedCity: signal<string | null>(null),
    }));

    const { fixture } = render();

    expect(ngMocks.find(fixture, '[data-testid="assign-loading"]')).toBeTruthy();
    expect(ngMocks.findAll(fixture, '[data-testid="assign-territory-list"]')).toHaveLength(0);
    expect(getAllByCitiesSpy).not.toHaveBeenCalled();
    expect(getAllSpy).not.toHaveBeenCalled();
  });

  it('waits for in-flight locator to resolve before fetching territories once with the resolved city', () => {
    const getAllByCitiesSpy = jest.spyOn(TerritoryRepositoryMock.prototype, 'getAllByCongregationAndCities');
    const isLocatorLoading = signal(true);
    const resolvedCity = signal<string | null>(null);

    MockInstance(CityLocatorService, () => ({
      isLoading: isLocatorLoading,
      resolvedCity,
    }));

    const { fixture, component } = render();

    expect(ngMocks.find(fixture, '[data-testid="assign-loading"]')).toBeTruthy();
    expect(getAllByCitiesSpy).not.toHaveBeenCalled();

    isLocatorLoading.set(false);
    resolvedCity.set('City 2');
    fixture.detectChanges();

    expect(component.selectedCity()).toBe('City 2');
    expect(getAllByCitiesSpy).toHaveBeenCalledTimes(1);
    expect(getAllByCitiesSpy).toHaveBeenCalledWith(congregationMock.id, ['City 2']);
    expect(ngMocks.findAll(fixture, '[data-testid="assign-loading"]')).toHaveLength(0);
    expect(ngMocks.find(fixture, '[data-testid="assign-territory-list"]')).toBeTruthy();
  });

  it('fetches all congregation territories when congregation has empty cities array', () => {
    const getAllSpy = jest.spyOn(TerritoryRepositoryMock.prototype, 'getAllByCongregation');
    const getAllByCitiesSpy = jest.spyOn(TerritoryRepositoryMock.prototype, 'getAllByCongregationAndCities');
    const emptyCitiesCongregation = { ...congregationMock, cities: [] };
    const userWithEmptyCities = userMockBuilder({ congregation: emptyCitiesCongregation });

    MockInstance(UserStateService, () => ({
      currentUser: userWithEmptyCities,
      user: signal(userWithEmptyCities),
    }));
    MockInstance(CityLocatorService, () => ({
      isLoading: signal(false),
      resolvedCity: signal<string | null>(ALL_OPTION),
    }));

    const { component, fixture } = render();
    fixture.detectChanges();

    expect(component.selectedCity()).toBe(ALL_OPTION);
    expect(getAllSpy).toHaveBeenCalledTimes(1);
    expect(getAllSpy).toHaveBeenCalledWith(congregationMock.id);
    expect(getAllByCitiesSpy).not.toHaveBeenCalled();
    expect(ngMocks.find(fixture, '[data-testid="assign-territory-list"]')).toBeTruthy();
  });

  it('does not overwrite user city selection when resolvedCity updates after initial fetch', () => {
    const getAllByCitiesSpy = jest.spyOn(TerritoryRepositoryMock.prototype, 'getAllByCongregationAndCities');
    const resolvedCity = signal<string | null>('City 1');

    MockInstance(CityLocatorService, () => ({
      isLoading: signal(false),
      resolvedCity,
    }));

    const { component, fixture } = render();
    fixture.detectChanges();

    expect(component.selectedCity()).toBe('City 1');
    expect(getAllByCitiesSpy).toHaveBeenCalledTimes(1);

    component.handleSelectedCityChange('City 2');
    resolvedCity.set('City 3');
    fixture.detectChanges();

    expect(component.selectedCity()).toBe('City 2');
    expect(getAllByCitiesSpy).toHaveBeenCalledTimes(2);
    expect(getAllByCitiesSpy).toHaveBeenLastCalledWith(congregationMock.id, ['City 2']);
  });

  it('resumes the congregation session stream on init', () => {
    const { component } = render();

    expect(component.state.header()).toBeNull();
    expect(getBO().getActiveSessionStream).toHaveBeenCalledWith(congregationMock.id);
  });

  it('renders the selected count in the dock', () => {
    const { fixture, component } = render();

    expect(component.state.selectedCount()).toBe(0);
    expect(ngMocks.find(fixture, '[data-testid="assign-dock-selected-badge"]').nativeElement.textContent.trim()).toBe(
      '0',
    );

    component.handleTerritoryCheck(true, mockTerritory1);
    fixture.detectChanges();

    expect(component.state.selectedCount()).toBe(1);
    expect(ngMocks.find(fixture, '[data-testid="assign-dock-selected-badge"]').nativeElement.textContent.trim()).toBe(
      '1',
    );
  });

  describe('session dock state', () => {
    it('hydrates the session and reflects it in the dock with stop button enabled', () => {
      resumeWith([designationInSession('D1', [mockTerritory1.id])]);

      const { fixture, component } = render();

      expect(component.state.hasActiveSession()).toBe(true);
      expect(component.isTerritoryAssigned(mockTerritory1.id)).toBe(true);
      expect(component.designationIdForTerritory(mockTerritory1.id)).toBe('D1');

      const dock = ngMocks.find(fixture, '[data-testid="assign-dock"]');
      expect(dock).toBeTruthy();
      expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="assign-dock-assigned-text"]'))).toContain(
        '1 já designado',
      );
      expect(ngMocks.find(fixture, '[data-testid="assign-dock-stop-button"]').nativeElement.disabled).toBe(false);
    });

    it('renders the plural copy when more than one territory is assigned', () => {
      resumeWith([designationInSession('D1', [mockTerritory1.id, mockTerritory2.id])]);

      const { fixture } = render();

      expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="assign-dock-assigned-text"]'))).toContain(
        '2 já designados',
      );
    });

    it('disables the stop button when there is no active session', () => {
      const { fixture } = render();

      expect(ngMocks.find(fixture, '[data-testid="assign-dock-stop-button"]').nativeElement.disabled).toBe(true);
      expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="assign-dock-assigned-text"]'))).toBe(
        'Nenhuma designação em andamento',
      );
    });
  });

  it('populates assignedDesignations on successful submit and clears only the submitted territories', () => {
    const { component } = render();
    component.handleTerritoryCheck(true, mockTerritory1);
    component.handleTerritoryCheck(true, mockTerritory2);

    submitDesignation(component, 'DESIG-1');

    expect(component.state.assignedDesignations().get('DESIG-1')).toEqual(
      new Set([mockTerritory1.id, mockTerritory2.id]),
    );
    expect(component.state.selectedCount()).toBe(0);
    expect(component.hasAlreadyBeenSelected(mockTerritory1.id)).toBe(true);
    expect(component.isTerritoryAssigned(mockTerritory1.id)).toBe(true);
    expect(component.designationIdForTerritory(mockTerritory2.id)).toBe('DESIG-1');
    expect(openSpy).toHaveBeenCalledWith(expect.stringContaining('DESIG-1'));
  });

  it('keeps the ticks and marks nothing as assigned when creation fails', () => {
    const { component } = render();
    component.handleTerritoryCheck(true, mockTerritory1);

    getBO().createDesignation.mockReturnValue(EMPTY);
    component.handleTerritoryFormSubmit();

    expect(component.state.assignedDesignations().size).toBe(0);
    expect(component.isTerritoryAssigned(mockTerritory1.id)).toBe(false);
    expect(component.state.selectedCount()).toBe(1);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('toasts an error message when designation creation fails', () => {
    const { component } = render();
    component.handleTerritoryCheck(true, mockTerritory1);

    getBO().createDesignation.mockReturnValue(throwError(() => new Error('Creation failed')));
    component.handleTerritoryFormSubmit();

    expect(component.state.isCreatingAssignment()).toBe(false);
    expect(getToaster().error).toHaveBeenCalledWith('Não foi possível criar a designação. Tente novamente.');
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('blocks a double submission while the designation creation is in flight', () => {
    const { component } = render();
    component.handleTerritoryCheck(true, mockTerritory1);

    const creation$ = new Subject<{ designation: Designation; header: DesignationsHeader }>();
    getBO().createDesignation.mockReturnValue(creation$.asObservable());

    component.handleTerritoryFormSubmit();
    expect(component.state.isCreatingAssignment()).toBe(true);

    // Re-submitting while in flight is ignored: no duplicate designation, no duplicate share.
    component.handleTerritoryFormSubmit();
    expect(getBO().createDesignation).toHaveBeenCalledTimes(1);

    creation$.next({ designation: designationInSession('DESIG-1', [mockTerritory1.id]), header });
    creation$.complete();

    expect(component.state.assignedDesignations().size).toBe(1);
    expect(openSpy).toHaveBeenCalledTimes(1);
  });

  it('re-triggers the share when Reenviar is requested for an assigned territory', () => {
    const { component } = render();
    component.handleTerritoryCheck(true, mockTerritory1);
    submitDesignation(component, 'DESIG-1');
    expect(openSpy).toHaveBeenCalledTimes(1);

    component.handleResendDesignation(mockTerritory1.id);

    expect(openSpy).toHaveBeenCalledTimes(2);
    expect(openSpy).toHaveBeenLastCalledWith(expect.stringContaining('DESIG-1'));
  });

  it('does nothing when Reenviar is requested for a territory that has no designation', () => {
    const { component } = render();

    component.handleResendDesignation('UNKNOWN-TERRITORY');

    expect(openSpy).not.toHaveBeenCalled();
  });

  describe('stop flow', () => {
    const renderWithActiveSession = () => {
      resumeWith([designationInSession('D1', [mockTerritory1.id])]);

      const rendered = render();
      rendered.fixture.detectChanges();

      return rendered;
    };

    it('asks for confirmation with the verbatim dialog copy', () => {
      const { component } = renderWithActiveSession();

      component.handleStopClick();

      expect(getDialog().open).toHaveBeenCalledWith(ConfirmDialogComponent, {
        data: {
          title: 'Encerrar Designações?',
          bodyText:
            '<p>Isso encerra a sessão atual de designação. Os territórios já designados continuam disponíveis para os publicadores trabalharem normalmente.</p>' +
            '<p class="mt-4 t-caption"><strong>Nota:</strong> As sessões de designação são encerradas automaticamente todos os dias à meia-noite.</p>',
        },
      });
    });

    it('closes the session and toasts on confirmation', () => {
      MockInstance(Dialog, (instance) => {
        (instance as jest.Mocked<Dialog>).open.mockReturnValue({ closed: of(true) } as never);
      });

      const { component, fixture } = renderWithActiveSession();

      component.handleStopClick();
      fixture.detectChanges();

      expect(getBO().closeHeader).toHaveBeenCalledWith(header.id);
      expect(component.state.hasActiveSession()).toBe(false);
      expect(component.state.assignedTerritoryCount()).toBe(0);
      expect(ngMocks.find(fixture, '[data-testid="assign-dock-stop-button"]').nativeElement.disabled).toBe(true);
      expect(ngMocks.formatText(ngMocks.find(fixture, '[data-testid="assign-dock-assigned-text"]'))).toBe(
        'Nenhuma designação em andamento',
      );
      expect(getToaster().success).toHaveBeenCalledWith('Designações em andamento encerradas com sucesso.');
    });

    it('keeps the session when the user cancels', () => {
      MockInstance(Dialog, (instance) => {
        (instance as jest.Mocked<Dialog>).open.mockReturnValue({ closed: of(false) } as never);
      });

      const { component } = renderWithActiveSession();

      component.handleStopClick();

      expect(getBO().closeHeader).not.toHaveBeenCalled();
      expect(component.state.hasActiveSession()).toBe(true);
      expect(getToaster().success).not.toHaveBeenCalled();
    });

    it('toasts an error message when closing the session fails', () => {
      MockInstance(Dialog, (instance) => {
        (instance as jest.Mocked<Dialog>).open.mockReturnValue({ closed: of(true) } as never);
      });

      const { component, fixture } = renderWithActiveSession();
      getBO().closeHeader.mockReturnValue(throwError(() => new Error('Close failed')));

      component.handleStopClick();
      fixture.detectChanges();

      expect(getBO().closeHeader).toHaveBeenCalledWith(header.id);
      expect(component.state.isStoppingSession()).toBe(false);
      expect(getToaster().error).toHaveBeenCalledWith('Não foi possível encerrar as designações. Tente novamente.');
      expect(getToaster().success).not.toHaveBeenCalled();
    });
  });
});
