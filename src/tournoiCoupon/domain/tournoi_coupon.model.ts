import { ITimestamp } from "../../_shared/domain/interface";
import { User } from "../../account/domain";
import { TournoiCouponState } from "./tournoi_coupon.enum";
import { TournoiCouponBet } from "../../tournoiCouponBet/domain";
import { Tournoi } from "../../tournoi/domain";

export class TournoiCoupon extends ITimestamp {
    id: string;
    user: Partial<User>;
    totalOdds: number;
    amount: number;
    gains: number;
    etat: TournoiCouponState;
    tournoiCouponBets: TournoiCouponBet[];
    isDeleted: boolean;
    isPaid: boolean;
    tournoi?: Tournoi;
    organization?: any;
}
