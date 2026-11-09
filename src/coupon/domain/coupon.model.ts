import { ITimestamp } from "../../_shared/domain/interface";
import { Account } from "../../account/domain/account.model";
import { CouponState } from "./coupon.enum";
import { CouponBet } from "../../couponBet/domain";

export class Coupon extends ITimestamp {
    id: string;
    account: Partial<Account>;
    user?: Partial<Account>;
    totalOdds: number;
    amount: number;
    gains: number;
    etat: CouponState;
    couponBets: CouponBet[];
    isDeleted: boolean;
    isPaid: boolean;
    tournoi?: any;
    organization?: any;
}
