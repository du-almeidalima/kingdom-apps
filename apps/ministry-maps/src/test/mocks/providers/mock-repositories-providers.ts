import { UserRepositoryMock } from '../models/user.mock';
import { CongregationRepositoryMock } from '../models/congregation.mock';
import { DesignationRepositoryMock } from '../models/designation.mock';
import { DesignationsHeaderRepositoryMock } from '../models/designations-header.mock';
import { DesignationsProgressRepositoryMock } from '../models/designations-progress.mock';
import { TerritoryRepositoryMock } from '../models/territory.mock';
import { DesignationRepository } from '../../../app/repositories/designation.repository';
import { DesignationsHeaderRepository } from '../../../app/repositories/designations-header.repository';
import { DesignationsProgressRepository } from '../../../app/repositories/designations-progress.repository';
import { TerritoryRepository } from '../../../app/repositories/territories.repository';
import { CongregationRepository } from '../../../app/repositories/congregation.repository';
import { UserRepository } from '../../../app/repositories/user.repository';
import { InvitationLinkRepository } from '../../../app/repositories/invitation-link.repository';
import { AuthRepositoryMock } from '../models/auth.mock';
import { AuthRepository } from '../../../app/repositories/auth.repository';
import { InvitationLinkRepositoryMock } from '../models/invitation-link.mock';
import { NotificationRepositoryMock } from '../models/notification.mock';
import { NotificationRepository } from '../../../app/repositories/notification.repository';
import { TerritoryNoteRepositoryMock } from '../models/territory-note.mock';
import { TerritoryNoteRepository } from '../../../app/repositories/territory-note.repository';

export const MOCK_REPOSITORIES_PROVIDERS = [
  {
    provide: UserRepository,
    useClass: UserRepositoryMock,
  },
  {
    provide: CongregationRepository,
    useClass: CongregationRepositoryMock,
  },
  {
    provide: TerritoryRepository,
    useClass: TerritoryRepositoryMock,
  },
  {
    provide: DesignationRepository,
    useClass: DesignationRepositoryMock,
  },
  {
    provide: DesignationsHeaderRepository,
    useClass: DesignationsHeaderRepositoryMock,
  },
  {
    provide: DesignationsProgressRepository,
    useClass: DesignationsProgressRepositoryMock,
  },
  {
    provide: TerritoryNoteRepository,
    useClass: TerritoryNoteRepositoryMock,
  },
  {
    provide: InvitationLinkRepository,
    useClass: InvitationLinkRepositoryMock,
  },
  {
    provide: AuthRepository,
    useClass: AuthRepositoryMock,
  },
  {
    provide: NotificationRepository,
    useClass: NotificationRepositoryMock,
  },
];
