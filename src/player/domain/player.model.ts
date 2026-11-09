import { ITimestamp } from '../../_shared/domain/interface';
import { TeamPlayer } from './team-player.model';

export class Player extends ITimestamp {
  id: string;
  name: string;
  age?: number;
  phone?: string;
  avatar?: string;
  licenceNo?: string;
  userId?: string;
  firstName?: string;
  lastName?: string;
  birthDate?: string;
  photoUrl?: string;
  position?: string;
  isSuspended?: boolean;
  mergedInto?: string;
  needsReview?: boolean;
  createdByOrganizationId?: string;
  createdByUserId?: string;
  inscriptions?: TeamPlayer[];
}
