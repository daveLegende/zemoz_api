import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class InfoAccountDto {

    @ApiProperty({ type: String, format: 'binary', name: 'image' })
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
        description: 'Identifiant du tournoi auquel cette info est rattachée',
    })
    @IsUUID()
    tournoiId: string;
}

export class UpdateInfoDTO extends PartialType(InfoAccountDto) {
    @ApiProperty({
      type: String,
      name: 'id',
      description: 'ID de l\'info',
    })
    @IsString()
    @IsUUID()
    id: string;
  }