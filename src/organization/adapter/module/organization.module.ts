import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizationEntity } from '../../framework/database/schema/organization.entity';
import { OrganizationMemberEntity } from '../../framework/database/schema/organization_member.entity';
import { OrganizationController } from './organization.controller';
import { OrganizationGuard } from '../guard/organization.guard';
import { AccountRepositoryModule } from '../../../account/framework/database/account.repository.module';
import { CloudinaryModule } from '../../../shared/infrastructure/cloudinary/cloudinary.module';
import { TeamModule } from '../../../team/adapter/module/team.module';
import { ArbitreModule } from '../../../arbitre/adapter/module/arbitre.module';
import { PlayerModule } from '../../../player/adapter/module/player.module';
import { PouleModule } from '../../../poule/adapter/module/poule.module';
import { MatchModule } from '../../../match/adapter/module/match.module';
import { BetModule } from '../../../bet/adapter/module/bet.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrganizationEntity, OrganizationMemberEntity]),
    AccountRepositoryModule,
    CloudinaryModule,
    TeamModule,
    ArbitreModule,
    PlayerModule,
    PouleModule,
    forwardRef(() => MatchModule),
    BetModule,
  ],
  controllers: [OrganizationController],
  providers: [OrganizationGuard],
  exports: [OrganizationGuard],
})
export class OrganizationModule {}
