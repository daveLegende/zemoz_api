import { DataSource } from 'typeorm';
import { AccountEntity } from '../../../account/framework/database/schema/account.entity';
import { CouponBetEntity } from '../../../couponBet/framework/schema/coupon_bet.entity';
import { CouponEntity } from '../../../coupon/framework/schema/coupon.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import { BetStatus } from '../../../couponBet/domain';
import { CouponState } from '../../../coupon/domain';
import { CouponService } from './coupon.service';

describe('CouponService.add accounting', () => {
  it('debits the user and credits the tournament organization in the same transaction', async () => {
    const user = { id: 'user-1', solde: 800 };
    const organizationAccount = {
      tresorerie: 100,
      expositionOuverte: 25,
    };
    const manager = {
      findOne: jest.fn(async (entity: unknown) => {
        if (entity === AccountEntity) return user;
        if (entity === TournoiEntity) {
          return { id: 'tournoi-1', organization: { id: 'organization-1' } };
        }
        return null;
      }),
      createQueryBuilder: jest.fn(() => {
        const queryBuilder = {
          setLock: jest.fn(),
          where: jest.fn(),
          getOne: jest.fn(async () => organizationAccount),
        };
        queryBuilder.setLock.mockReturnValue(queryBuilder);
        queryBuilder.where.mockReturnValue(queryBuilder);
        return queryBuilder;
      }),
      save: jest.fn(async (...args: unknown[]) => args[args.length - 1]),
    };
    const dataSource = {
      transaction: jest.fn(async (callback: (transactionManager: typeof manager) => unknown) =>
        callback(manager),
      ),
    };
    const service = new CouponService(
      { coupons: {} } as any,
      { users: { findOneByID: jest.fn().mockResolvedValue(user) } } as any,
      {
        bets: {
          findOne: jest.fn().mockResolvedValue({
            id: 'bet-1',
            odds: { home: 2 },
            competition: { id: 'tournoi-1', bettingEnabled: true },
          }),
        },
      } as any,
      {} as any,
      dataSource as unknown as DataSource,
    );

    await service.add({
      user: user.id,
      amount: 200,
      etat: CouponState.PENDING,
      couponBets: [
        {
          bet: 'bet-1',
          selectedOptions: { home: 2 },
          status: BetStatus.PENDING,
        },
      ],
    } as any);

    expect(user.solde).toBe(600);
    expect(organizationAccount.tresorerie).toBe(300);
    expect(organizationAccount.expositionOuverte).toBe(225);
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(manager.save).toHaveBeenCalledWith(user);
    expect(manager.save).toHaveBeenCalledWith(organizationAccount);
    expect(manager.save).toHaveBeenCalledWith(
      CouponEntity,
      expect.objectContaining({ amount: 200, gains: 400 }),
    );
    expect(manager.save).toHaveBeenCalledWith(
      CouponBetEntity,
      expect.objectContaining({ bet: expect.objectContaining({ id: 'bet-1' }) }),
    );
  });
});
