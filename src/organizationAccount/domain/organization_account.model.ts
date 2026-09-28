import { ITimestamp } from '../../_shared/domain/interface';
import { OrganizationEntity } from '../../organization/framework/database/schema/organization.entity';

export class OrganizationAccount extends ITimestamp {
  id: string;
  organization: OrganizationEntity;
  tresorerie: number;
  expositionOuverte: number;
}

export function asMoney(value: number | string | null | undefined): number {
  return Number(value ?? 0);
}
