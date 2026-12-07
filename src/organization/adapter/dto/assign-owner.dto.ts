import { Type, Transform } from 'class-transformer';
import {
  ApiHideProperty,
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  Validate,
  ValidateNested,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'exactlyOneOwnerOption', async: false })
class ExactlyOneOwnerOptionConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const body = args.object as AssignOwnerDto;
    return (
      [body.accountId, body.email, body.newAccount].filter(
        (value) => value !== undefined && value !== null,
      ).length === 1
    );
  }

  defaultMessage(): string {
    return 'Fournissez exactement une option : accountId, email ou newAccount';
  }
}

@ValidatorConstraint({ name: 'ownerEmailOrPhoneRequired', async: false })
class OwnerEmailOrPhoneConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const account = args.object as NewOwnerAccountDto;
    return Boolean(account.email?.trim() || account.phone?.trim());
  }

  defaultMessage(): string {
    return 'Un e-mail ou un téléphone est requis pour créer le compte';
  }
}

export class NewOwnerAccountDto {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  firstname: string;

  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  lastname: string;

  @ApiPropertyOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  phone?: string;

  @ApiPropertyOptional({ minLength: 8 })
  @IsOptional()
  @IsString()
  @MinLength(8)
  password?: string;

  @ApiHideProperty()
  @Validate(OwnerEmailOrPhoneConstraint)
  private readonly contactValidation?: string;
}

export class AssignOwnerDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  accountId?: string;

  @ApiPropertyOptional({ format: 'email' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ type: NewOwnerAccountDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NewOwnerAccountDto)
  newAccount?: NewOwnerAccountDto;

  @ApiHideProperty()
  @Validate(ExactlyOneOwnerOptionConstraint)
  private readonly ownerOptionValidation?: string;
}
