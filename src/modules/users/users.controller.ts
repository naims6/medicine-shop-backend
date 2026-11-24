import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ApiEnvelope,
  ApiPaginatedEnvelope,
} from '../../common/decorators/api-envelope.decorator.js';
import { Auth } from '../../common/decorators/auth.decorator.js';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { UserResponseDto } from '../../common/dto/user-response.dto.js';
import { Role } from '../../common/types/role.enum.js';
import { ChangePasswordResponseDto } from './dto/change-password-response.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { DeleteUserResponseDto } from './dto/delete-user-response.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@Auth(Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiEnvelope(UserResponseDto, HttpStatus.CREATED)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createUser(@Body() createUserDto: CreateUserDto) {
    return this.usersService.createUser(createUserDto);
  }

  @ApiPaginatedEnvelope(UserResponseDto)
  @Get()
  async getAllUsers(@Query() paginationDto: PaginationDto) {
    return this.usersService.getAllUsers(paginationDto);
  }

  @ApiEnvelope(UserResponseDto)
  @Patch(':id')
  async updateUser(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.updateUser(id, updateUserDto);
  }

  @ApiEnvelope(ChangePasswordResponseDto)
  @Patch(':id/password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @Param('id') id: string,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.usersService.changePassword(id, dto);
    return {
      success: true,
      message: `Password changed for user ${id}. All active sessions have been revoked.`,
    };
  }

  @ApiEnvelope(DeleteUserResponseDto)
  @Delete(':id')
  async deleteUser(@Param('id') id: string) {
    return this.usersService.deleteUser(id);
  }
}
