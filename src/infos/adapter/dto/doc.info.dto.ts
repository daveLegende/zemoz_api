import { ApiProperty } from "@nestjs/swagger";
import { IsOptional, IsString } from "class-validator";

export class DocInfoOutputDto {
    @ApiProperty({
        type: String,
        name: 'id',
    })
    @IsString()
    id: string;

    @ApiProperty({ type: String, format: 'binary', name: 'image' })
    @IsOptional()
    image: string;
    
    @ApiProperty({
        type: String,
        description: 'exemple Info A',
        uniqueItems: true,
    })
    @IsString()
    title: string;

    @ApiProperty({
        type: String,
        description: 'description',
    })
    @IsString()
    desc: string;

    @ApiProperty({
        type: String,
        format: 'uuid',
        description: 'Identifiant du tournoi associé',
    })
    @IsString()
    tournoiId: string;
}