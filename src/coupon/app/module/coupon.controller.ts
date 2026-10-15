import { IIDParamDTO } from '../../../_shared/app/dto';
import { Coupon } from '../../../coupon/domain';
import { ICreateCouponDTO, IUpdateCouponDTO } from '../dto';
import { IUpdateMatchDTO } from '../../../match/app/dto';

import { PaginatedResult, PaginationQuery } from '../../../_shared/domain/pagination';
export abstract class ICouponController {
  abstract all(query?: PaginationQuery): Promise<PaginatedResult<Coupon>>;

  abstract show(param: IIDParamDTO): Promise<Coupon>;

  abstract create(data: ICreateCouponDTO, file?: any): Promise<Coupon>;

  abstract search(data: Partial<Coupon>, file?: any): Promise<Coupon>;

  abstract update(data: IUpdateCouponDTO, file?: any): Promise<Coupon>;

  abstract setState(param: IIDParamDTO): Promise<boolean>;

  abstract remove(param: IIDParamDTO): Promise<boolean>;

  abstract checkCoupons(data: IUpdateMatchDTO): Promise<any>;

  // abstract getMatchPendingCoupons(param: IIDParamDTO): Promise<Coupon[]>;

  abstract getPendingCoupons(tournoiId?: string): Promise<Coupon[]>;
}
