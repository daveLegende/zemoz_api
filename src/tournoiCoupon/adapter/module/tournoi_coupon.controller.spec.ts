import { ITournoiCouponService } from '../../../tournoiCoupon/app/module';
import { TournoiCouponController } from './tournoi_coupon.controller';

describe('TournoiCouponController personal history', () => {
  it('fetches coupons for the authenticated account, not its organization', async () => {
    const page = {
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    };
    const tournoiCouponService = {
      fetchAll: jest.fn().mockResolvedValue(page),
      fetchByOrganization: jest.fn(),
    } as unknown as ITournoiCouponService;
    const controller = new TournoiCouponController(tournoiCouponService);
    const query = { page: 1, limit: 20 };

    await controller.mine(
      { account: { id: 'customer-id' }, organizationIds: ['organization-id'] },
      query,
    );

    expect(tournoiCouponService.fetchAll).toHaveBeenCalledWith(
      query,
      'customer-id',
    );
    expect(tournoiCouponService.fetchByOrganization).not.toHaveBeenCalled();
  });
});
