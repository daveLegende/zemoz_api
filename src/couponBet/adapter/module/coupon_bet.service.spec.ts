import { CouponBetService } from './coupon_bet.service';

describe('CouponBetService organization list', () => {
  it('restricts coupon bets to coupons belonging to the organization', async () => {
    const repository = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const service = new CouponBetService(
      { couponBets: repository } as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await service.fetchByOrganization('organization-id');

    expect(repository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          coupon: { tournoi: { organization: { id: 'organization-id' } } },
        },
      }),
    );
  });

  it('keeps an optional tournament filter inside the organization scope', async () => {
    const repository = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const service = new CouponBetService(
      { couponBets: repository } as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await service.fetchByOrganization('organization-id', {
      tournoiId: 'tournament-id',
    });

    expect(repository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          coupon: {
            tournoi: {
              id: 'tournament-id',
              organization: { id: 'organization-id' },
            },
          },
        },
      }),
    );
  });
});
