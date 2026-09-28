import { Column, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ATimestamp } from '../../../../_shared/framework/timestamp.abstract';
import { OrganizationEntity } from '../../../../organization/framework/database/schema/organization.entity';
import { OrganizationAccount } from '../../../domain';

@Entity('organization_account')
export class OrganizationAccountEntity extends ATimestamp implements OrganizationAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @OneToOne(() => OrganizationEntity, { nullable: false })
  @JoinColumn({ name: 'organization_id' })
  organization: OrganizationEntity;

  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0 })
  tresorerie: number;

  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0, name: 'exposition_ouverte' })
  expositionOuverte: number;
}
