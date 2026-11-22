import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Valid email address is required' })
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters long' })
  password?: string;

  @IsOptional()
  @IsString()
  @IsIn(['Admin', 'Salesman', 'admin', 'salesman'], {
    message: 'Role must be either Admin or Salesman',
  })
  role?: string;

  @IsOptional()
  @IsString()
  @IsIn(['Active', 'Inactive', 'active', 'inactive'], {
    message: 'Status must be either Active or Inactive',
  })
  status?: string;

  @IsOptional()
  @IsString()
  phone?: string;
}
