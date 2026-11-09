import { ITimestamp } from '../../_shared/domain/interface';
import { TicketDuration, TicketPosition, TicketState, TicketType } from './ticket.enum';
import { Account } from '../../account/domain/account.model';
import { Match } from '../../match/domain';


export class Ticket extends ITimestamp {
  id: string;
  type: TicketType;
  duree: TicketDuration;
  amount: number;
  date: Date;
  lastScanDate?: Date;
  etat: TicketState;
  account: Partial<Account>;
  user?: Partial<Account>;
  position?: TicketPosition;
  qrCode?: string;
  code?: string;
  matchs?: Match[];
  isDeleted: boolean;
  tournoi?: any;
  organization?: any;
}
