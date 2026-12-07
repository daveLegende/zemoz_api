import { forwardRef, Module } from '@nestjs/common';
import { CouponBetService } from './coupon_bet.service';
import { CouponBetController } from '.';
import { BetRepositoryModule } from '../../../bet/framework/bet.module.repository';
import { ICouponBetService } from '../../../couponBet/app/module';
import { CouponBetRepositoryModule } from '../../../couponBet/framework/coupon.module.repository';
import { CouponRepositoryModule } from '../../../coupon/framework/coupon.module.repository';
import { AuthApiModule } from '../../../account/framework/API';
import { UserRepositoryModule } from '../../../account/framework/database/user.repository.module';
import { AdminAuthApiModule } from '../../../account/framework/API';
import { AdminRepositoryModule } from '../../../account/framework/database/admin.repository.module';
import { MatchRepositoryModule } from '../../../match/framework/database/match.repository.module';
import { OrganizationModule } from '../../../organization/adapter/module/organization.module';


@Module({
  imports: [
    CouponBetRepositoryModule, 
    CouponRepositoryModule, 
    BetRepositoryModule,
    UserRepositoryModule,
    MatchRepositoryModule,
    AuthApiModule,
    AdminRepositoryModule,
    AdminAuthApiModule,
    forwardRef(() => OrganizationModule),
  ],
  controllers: [CouponBetController],
  providers: [{ provide: ICouponBetService, useClass: CouponBetService }],
  exports: [ICouponBetService, CouponBetRepositoryModule],
})
export class CouponBetModule {}
