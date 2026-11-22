import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty({ message: 'Name is required' })
  name!: string;

  @IsEmail({}, { message: 'Valid email address is required' })
  @IsNotEmpty({ message: 'Email is required' })
  email!: string;

  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters long' })
  password!: string;

  @IsString()
  @IsIn(['Admin', 'Salesman', 'admin', 'salesman'], {
    message: 'Role must be either Admin or Salesman',
  })
  role!: string;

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
