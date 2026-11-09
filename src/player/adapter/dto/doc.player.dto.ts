import { ApiProperty } from '@nestjs/swagger';
import {
    IsInt,
    IsPhoneNumber,
    IsString,
} from 'class-validator';

export class DocPlayerOutputDTO {
    @ApiProperty({ type: String, name: 'id' })
    id: string;

    @ApiProperty({
        type: String,
        name: 'name',
        description: 'nom complet du joueur',
    })
    @IsString()
    name: string;

    @ApiProperty({
        type: Number,
        name: 'age',
        description: 'Age du joueur',
    })
    @IsInt()
    age: number;

    @ApiProperty({
        type: String,
        name: 'phone',
        description:
            'Le numero de téléphone du joueur',
    })
    @IsPhoneNumber()
    phone: string;

    @ApiProperty({ type: String, format: 'binary', name: 'avatar' })
    avatar?: string;

    @ApiProperty({ type: String, name: 'licenceNo', required: false })
    licenceNo?: string;

    @ApiProperty({ type: String, name: 'firstName', required: false })
    firstName?: string;

    @ApiProperty({ type: String, name: 'lastName', required: false })
    lastName?: string;

    @ApiProperty({ type: String, name: 'photoUrl', required: false })
    photoUrl?: string;
}
