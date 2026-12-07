import { Module } from '@nestjs/common';
import { AccountGuardModule } from '../../account/adapter/guard/account-guard.module';
import { MatchModule } from '../../match/adapter/module/match.module';
import { TournamentPlanningController } from './planning.controller';
import { TournamentPlanningGuard } from './planning.guard';
import { TournamentPlanningService } from './planning.service';

@Module({
  imports: [AccountGuardModule, MatchModule],
  controllers: [TournamentPlanningController],
  providers: [TournamentPlanningGuard, TournamentPlanningService],
})
export class TournamentPlanningModule {}
