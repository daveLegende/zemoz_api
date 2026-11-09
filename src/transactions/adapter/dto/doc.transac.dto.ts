import { ApiProperty } from "@nestjs/swagger";
import { IsEnum, IsNumber, IsOptional, IsString } from "class-validator";
import { TransactionType } from "../../domain";

export class DocTransactionOutputDto {
    @ApiProperty({
        type: String,
        name: 'id',
    })
    @IsString()
    id: string;

    @ApiProperty({
        type: Number,
        name: 'amount',
        description: 'montant du ticket',
        required: true,
    })
    @IsNumber()
    amount: number;

    @ApiProperty({
        type: Number,
        name: 'frais',
        description: 'Frais de pourcentage',
    })
    @IsNumber()
    @IsOptional()
    frais: number;

    @ApiProperty({ description: 'DEPOT ou RETRAIT', enum: TransactionType })
    @IsEnum(TransactionType)
    type: TransactionType;

    @ApiProperty({ description: 'phone du user', type: String })
    @IsString()
    phone: string;

    @ApiProperty({ description: 'Utilisateur destinataire de la transaction', type: Object })
    user?: { id: string; firstname: string; lastname: string; email?: string; phone: string };

    @ApiProperty({ description: 'Administrateur ayant effectué la transaction', type: Object })
    admin?: { id: string; firstname: string; lastname: string; email?: string; phone: string };

    @ApiProperty({ description: 'Utilisateur destinataire de la transaction', type: Object })
    recipient?: { id: string; firstname: string; lastname: string; email?: string; phone: string };

    @ApiProperty({ description: 'Super administrateur ayant effectué la transaction', type: Object })
    processedBy?: { id: string; firstname: string; lastname: string; email?: string; phone: string };

}