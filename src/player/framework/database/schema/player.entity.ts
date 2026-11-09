import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { ATimestamp } from '../../../../_shared/framework/timestamp.abstract';
import { Player } from '../../../../player/domain';
import { TeamPlayerEntity } from './team-player.entity';

@Entity('players')
export class PlayerEntity extends ATimestamp implements Player {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    name: string;

    @Column({ name: 'licence_no', nullable: true, unique: true })
    licenceNo?: string;

    @Column({ name: 'user_id', type: 'uuid', nullable: true, unique: true })
    userId?: string;

    @Column({ name: 'first_name', nullable: true })
    firstName?: string;

    @Column({ name: 'last_name', nullable: true })
    lastName?: string;

    @Column({ name: 'birth_date', type: 'date', nullable: true })
    birthDate?: string;

    @Column({ nullable: true, default: 18 })
    age: number;

    @Column({ nullable: true })
    phone?: string;

    @Column({ nullable: true })
    avatar?: string;

    @Column({ name: 'photo_url', nullable: true })
    photoUrl?: string;

    @Column({ nullable: true })
    position?: string;

    @Column({ name: 'is_suspended', default: false })
    isSuspended: boolean;

    @Column({ name: 'merged_into', type: 'uuid', nullable: true })
    mergedInto?: string;

    @Column({ name: 'needs_review', default: false })
    needsReview: boolean;

    @Column({ name: 'created_by_organization_id', type: 'uuid', nullable: true })
    createdByOrganizationId?: string;

    @Column({ name: 'created_by_user_id', type: 'uuid', nullable: true })
    createdByUserId?: string;

    @OneToMany(() => TeamPlayerEntity, (inscription) => inscription.player)
    inscriptions?: TeamPlayerEntity[];
}
