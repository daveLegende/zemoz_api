import { CouponController } from './coupon.controller';
import { ICouponService } from '../../../coupon/app/module';

describe('CouponController personal history', () => {
  it('fetches coupons for the authenticated account, not its organization', async () => {
    const page = {
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    };
    const couponService = {
      fetchAll: jest.fn().mockResolvedValue(page),
      fetchByOrganization: jest.fn(),
    } as unknown as ICouponService;
    const controller = new CouponController(couponService);
    const query = { page: 1, limit: 20 };

    await controller.mine(
      { account: { id: 'customer-id' }, organizationIds: ['organization-id'] },
      query,
    );

    expect(couponService.fetchAll).toHaveBeenCalledWith(
      query,
      'customer-id',
    );
    expect(couponService.fetchByOrganization).not.toHaveBeenCalled();
  });
});
