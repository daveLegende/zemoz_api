import { ApiProperty, PartialType } from "@nestjs/swagger";
import { IsArray, IsBoolean, IsEnum, IsNumber, IsString, IsUUID } from "class-validator";
import { CouponState } from "../../../coupon/domain";

export class DocCouponOutputDto {
    @ApiProperty({
        type: String,
        name: 'id',
        description: 'ID',
    })
    @IsString()
    @IsUUID()
    id: string;


    @ApiProperty({
        type: Object,
        name: 'user',
        description: 'Utilisateur ayant placé le coupon',
    })
    user: { id: string; firstname: string; lastname: string; email?: string; phone: string };

    @ApiProperty({ type: Object, description: 'Tournoi associé au coupon' })
    tournoi?: object;

    @ApiProperty({ type: Object, description: 'Organisation du tournoi' })
    organization?: object;

    @ApiProperty({
        type: Array,
        name: 'Coupons id',
    })
    @IsArray()
    Coupons: string[];

    @ApiProperty({ description: 'les cotes avec les options', type: Number })
    totalOdds: number;

    @ApiProperty({
        type: Number,
        name: 'amount',
    })
    @IsNumber()
    amount: number;

    @ApiProperty({
        type: Number,
        name: 'gains',
    })
    @IsNumber()
    gains: number;

    @ApiProperty({
        enum: CouponState,
        name: 'etat',
        description: 'PERDU ou GAGNER ou PENDING',
    })
    @IsEnum(CouponState)
    etat: CouponState;

    @ApiProperty({
        type: Boolean,
        name: 'isPaid',
    })
    @IsBoolean()
    isPaid: boolean;
}