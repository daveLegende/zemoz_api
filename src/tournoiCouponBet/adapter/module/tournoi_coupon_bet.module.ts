import { Module } from '@nestjs/common';
import { TournoiCouponBetService } from './tournoi_coupon_bet.service';
import { TournoiCouponBetController } from '.';
import { BetRepositoryModule } from '../../../bet/framework/bet.module.repository';
import { TournoiCouponBetRepositoryModule } from '../../../tournoiCouponBet/framework/tournoi_coupon_bet.module.repository';
import { TournoiCouponRepositoryModule } from '../../../tournoiCoupon/framework/tournoi_coupon.module.repository';
import { AuthApiModule } from '../../../account/framework/API';
import { UserRepositoryModule } from '../../../account/framework/database/user.repository.module';
import { AdminAuthApiModule } from '../../../account/framework/API';
import { AdminRepositoryModule } from '../../../account/framework/database/admin.repository.module';
import { MatchRepositoryModule } from '../../../match/framework/database/match.repository.module';
import { ITournoiCouponBetService } from '../../../tournoiCouponBet/app/module';
import { OrganizationModule } from '../../../organization/adapter/module/organization.module';


@Module({
  imports: [
    TournoiCouponBetRepositoryModule,
    TournoiCouponRepositoryModule,
    BetRepositoryModule,
    UserRepositoryModule,
    MatchRepositoryModule,
    AuthApiModule,
    AdminRepositoryModule,
    AdminAuthApiModule,
    OrganizationModule,
  ],
  controllers: [TournoiCouponBetController],
  providers: [{ provide: ITournoiCouponBetService, useClass: TournoiCouponBetService }],
  exports: [ITournoiCouponBetService, TournoiCouponBetRepositoryModule],
})
export class TournoiCouponBetModule { }
