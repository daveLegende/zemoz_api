import { TournoiCouponBetService } from './tournoi_coupon_bet.service';

describe('TournoiCouponBetService organization list', () => {
  it('restricts tournament coupon bets to the organization', async () => {
    const repository = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const service = new TournoiCouponBetService(
      { tournoiCouponBets: repository } as any,
      {} as any,
      {} as any,
    );

    await service.fetchByOrganization('organization-id');

    expect(repository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tournoiCoupon: {
            tournoi: { organization: { id: 'organization-id' } },
          },
        },
      }),
    );
  });

  it('keeps an optional tournament filter inside the organization scope', async () => {
    const repository = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const service = new TournoiCouponBetService(
      { tournoiCouponBets: repository } as any,
      {} as any,
      {} as any,
    );

    await service.fetchByOrganization('organization-id', {
      tournoiId: 'tournament-id',
    });

    expect(repository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tournoiCoupon: {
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
