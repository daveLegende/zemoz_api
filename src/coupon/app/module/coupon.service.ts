import { Coupon } from "../../../coupon/domain";
import { ICreateCouponDTO, IUpdateCouponDTO } from "../dto";
import { IUpdateMatchDTO } from "../../../match/app/dto";

import { PaginatedResult, PaginationQuery } from '../../../_shared/domain/pagination';
export abstract class ICouponService {
  abstract add(data: ICreateCouponDTO): Promise<Coupon>;

  abstract fetchAll(query?: PaginationQuery, accountId?: string): Promise<PaginatedResult<Coupon>>;

  abstract fetchByOrganization(organizationId: string, query?: PaginationQuery): Promise<PaginatedResult<Coupon>>;

  abstract fetchOne(id: string, accountId?: string): Promise<Coupon>;

  abstract edit(data: IUpdateCouponDTO): Promise<Coupon>;

  abstract setState(id: string): Promise<boolean>;

  abstract search(data: Partial<Coupon>, accountId?: string): Promise<Coupon>;

  abstract remove(id: string): Promise<boolean>;

  abstract checkCoupons(data: IUpdateMatchDTO): Promise<any>;

  abstract validatePendingCoupons(): Promise<any>;

  // abstract getMatchPendingCoupons(id: string): Promise<Coupon[]>;

  abstract getPendingCoupons(accountId?: string, tournoiId?: string): Promise<Coupon[]>;

}
