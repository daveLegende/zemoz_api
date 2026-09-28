import { ApiProperty } from '@nestjs/swagger';
import { RegisterAccountDTO } from './account.input.dto';

export { RegisterAccountDTO as RegisterAccoutDTO };

export class DocUserOutputDTO {
  @ApiProperty()
  id: string;
}