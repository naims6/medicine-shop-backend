import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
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
  @Get(':id')
  async getUserById(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.findById(id);
  }

  @ApiEnvelope(UserResponseDto)
  @Patch(':id')
  async updateUser(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.updateUser(id, updateUserDto);
  }

  @ApiEnvelope(DeleteUserResponseDto)
  @Delete(':id')
  async deleteUser(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.deleteUser(id);
  }
}
