import { Module } from '@nestjs/common';
import { IPlayerService } from '../../../player/app/module';
import { PlayerRepositoryModule } from '../../../player/framework/database/player.repository.module';
import { TeamPlayerRepositoryModule } from '../../../player/framework/database/team-player.repository.module';
import { PlayerController } from './player.controller';
import { PlayerService } from './player.service';
import { TeamRepositoryModule } from '../../../team/framework/database/team.repository.module';
import { AdminAuthApiModule } from '../../../account/framework/API';
import { AdminRepositoryModule } from '../../../account/framework/database/admin.repository.module';
import { AuthApiModule } from '../../../account/framework/API';
import { UserRepositoryModule } from '../../../account/framework/database/user.repository.module';
import { CloudinaryModule } from '../../../shared/infrastructure/cloudinary/cloudinary.module';
import { CompetitionModule } from '../../../competition/competition.module';


@Module({
  imports: [
    PlayerRepositoryModule,
    TeamPlayerRepositoryModule,
    TeamRepositoryModule,
    UserRepositoryModule,
    AuthApiModule,
    AdminRepositoryModule, 
    AdminAuthApiModule,
    CloudinaryModule,
    CompetitionModule,
  ],
  controllers: [PlayerController],
  providers: [{ provide: IPlayerService, useClass: PlayerService }],
  exports: [IPlayerService, PlayerRepositoryModule, TeamPlayerRepositoryModule],
})
export class PlayerModule {}
