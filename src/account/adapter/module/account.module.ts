import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountEntity } from '../../framework/database/schema/account.entity';
import { AccountController } from './account.controller';
import { AccountStatsService } from './account-stats.service';
import { OrganizationStatsGuard } from '../guard/organization-stats.guard';

@Module({
  imports: [TypeOrmModule.forFeature([AccountEntity])],
  controllers: [AccountController],
  providers: [AccountStatsService, OrganizationStatsGuard],
})
export class AccountModule {}
