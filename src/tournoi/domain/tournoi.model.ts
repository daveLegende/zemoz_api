import { ITimestamp } from '../../_shared/domain/interface';
import { Team } from '../../team/domain';
import { Bet } from '../../bet/domain';

export class Tournoi extends ITimestamp {
  id: string;
  name: string;
  logo?: string;
  editionName?: string;
  edition?: number;
  annee?: Date;
  winner?: Team;
  bets?: Bet[];
  status?: string;
  slug?: string;
  ticketsEnabled?: boolean;
  bettingEnabled?: boolean;
  organization?: any;
}

