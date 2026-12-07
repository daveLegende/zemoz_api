import 'reflect-metadata';
import { OrganizationModule } from './organization.module';
import { MatchModule } from '../../../match/adapter/module/match.module';
import { CouponModule } from '../../../coupon/adapter/module/coupon.module';
import { CouponBetModule } from '../../../couponBet/adapter/module/coupon_bet.module';

const resolveForwardRef = (moduleRef: any) =>
  typeof moduleRef?.forwardRef === 'function'
    ? moduleRef.forwardRef()
    : moduleRef;

describe('OrganizationModule imports', () => {
  it('resolves the organization, match, and coupon module cycle', () => {
    const organizationImports = Reflect.getMetadata(
      'imports',
      OrganizationModule,
    ).map(resolveForwardRef);
    const couponImports = Reflect.getMetadata('imports', CouponModule).map(
      resolveForwardRef,
    );
    const couponBetImports = Reflect.getMetadata(
      'imports',
      CouponBetModule,
    ).map(resolveForwardRef);

    expect(organizationImports).not.toContain(undefined);
    expect(organizationImports).toContain(MatchModule);
    expect(couponImports).toContain(OrganizationModule);
    expect(couponBetImports).toContain(OrganizationModule);
  });
});
