import { Injectable } from '@nestjs/common';
import { DataSource, EntitySubscriberInterface, EventSubscriber, InsertEvent } from 'typeorm';
import { OrganizationEntity } from '../../../organization/framework/database/schema/organization.entity';
import { OrganizationAccountEntity } from './schema/organization_account.entity';

@EventSubscriber()
@Injectable()
export class OrganizationAccountSubscriber implements EntitySubscriberInterface<OrganizationEntity> {
  constructor(dataSource: DataSource) {
    dataSource.subscribers.push(this);
  }

  listenTo() {
    return OrganizationEntity;
  }

  async afterInsert(event: InsertEvent<OrganizationEntity>): Promise<void> {
    if (!event.entity?.id) return;

    const existing = await event.manager.findOne(OrganizationAccountEntity, {
      where: { organization: { id: event.entity.id } },
    });
    if (existing) return;

    const account = event.manager.create(OrganizationAccountEntity, {
      organization: { id: event.entity.id } as OrganizationEntity,
      tresorerie: 0,
      expositionOuverte: 0,
    });
    await event.manager.save(account);
  }
}
