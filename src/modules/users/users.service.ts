import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { createPaginationMeta } from '../../common/dto/pagination.dto.js';
import type { PaginatedResult } from '../../common/interfaces/api-response.interface.js';
import { Role, UserStatus } from '../../common/types/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Models } from '../../prisma/contract.d.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { QueryUsersDto } from './dto/query-users.dto.js';

export type UserEntity = Omit<Models.public_User, 'sales'>;
export type SafeUser = Omit<UserEntity, 'password' | 'refreshTokenHash'>;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  sanitizeUser(user: UserEntity): SafeUser {
    const sanitizedUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      phone: user.phone,
      isDeleted: user.isDeleted,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
    return sanitizedUser;
  }

  async createUser(dto: CreateUserDto): Promise<SafeUser> {
    const cleanEmail = dto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user
      .where({ email: cleanEmail })
      .first();

    if (existingUser) {
      throw new ConflictException(
        `User with email "${dto.email}" already exists`,
      );
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const roleValue = (
      dto.role.toLowerCase() === 'admin' ? Role.ADMIN : Role.SALESMAN
    ) as 'Admin' | 'Salesman';
    const statusValue = (
      dto.status?.toLowerCase() === 'inactive'
        ? UserStatus.INACTIVE
        : UserStatus.ACTIVE
    ) as 'Active' | 'Inactive';

    const created = await this.prisma.user.create({
      name: dto.name.trim(),
      email: cleanEmail,
      password: hashedPassword,
      role: roleValue,
      status: statusValue,
      phone: dto.phone?.trim() ?? null,
      isDeleted: false,
    });

    return this.sanitizeUser(created);
  }

  async updateUser(id: string, dto: UpdateUserDto): Promise<SafeUser> {
    const existingUser = await this.prisma.user.where({ id }).first();

    if (!existingUser || existingUser.isDeleted) {
      throw new NotFoundException(`User with id ${id} not found`);
    }

    const dataToUpdate: Record<string, unknown> = {};

    if (dto.name !== undefined) {
      dataToUpdate.name = dto.name.trim();
    }

    if (dto.email !== undefined) {
      const cleanEmail = dto.email.trim().toLowerCase();
      if (cleanEmail !== existingUser.email) {
        const duplicate = await this.prisma.user
          .where({ email: cleanEmail })
          .first();
        if (duplicate) {
          throw new ConflictException(
            `User with email "${dto.email}" already exists`,
          );
        }
        dataToUpdate.email = cleanEmail;
      }
    }

    if (dto.password) {
      dataToUpdate.password = await bcrypt.hash(dto.password, 10);
    }

    if (dto.role !== undefined) {
      dataToUpdate.role =
        dto.role.toLowerCase() === 'admin' ? Role.ADMIN : Role.SALESMAN;
    }

    if (dto.status !== undefined) {
      dataToUpdate.status =
        dto.status.toLowerCase() === 'inactive'
          ? UserStatus.INACTIVE
          : UserStatus.ACTIVE;
    }

    if (dto.phone !== undefined) {
      dataToUpdate.phone = dto.phone?.trim() ?? null;
    }

    if (Object.keys(dataToUpdate).length === 0) {
      return this.sanitizeUser(existingUser);
    }

    await this.prisma.user.where({ id }).update(dataToUpdate);
    const updated = await this.prisma.user.where({ id }).first();
    return this.sanitizeUser(updated!);
  }

  async findByEmail(email: string): Promise<UserEntity | null> {
    const cleanEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.where({ email: cleanEmail }).first();

    if (!user || user.isDeleted) {
      return null;
    }

    return user;
  }

  async findById(id: string): Promise<SafeUser> {
    const user = await this.prisma.user.where({ id }).first();

    if (!user || user.isDeleted) {
      throw new NotFoundException(`User with id ${id} not found`);
    }

    return this.sanitizeUser(user);
  }

  async getAllUsers(
    paginationDto?: QueryUsersDto,
  ): Promise<PaginatedResult<SafeUser>> {
    const page = paginationDto?.page ?? 1;
    const limit = paginationDto?.limit ?? 10;
    const skip = paginationDto?.skip ?? (page - 1) * limit;

    let query = this.prisma.user.where({ isDeleted: false });

    // Search: case-insensitive match on name, email, or phone
    if (paginationDto?.search?.trim()) {
      const term = paginationDto.search.trim().toLowerCase();
      query = query.where((u, { fns }) =>
        fns.or(
          u.name.ilike(`%${term}%`),
          u.email.ilike(`%${term}%`),
          u.phone.ilike(`%${term}%`),
        ),
      );
    }

    // Role filter
    if (paginationDto?.role) {
      const roleValue = (
        paginationDto.role.toLowerCase() === 'admin'
          ? Role.ADMIN
          : Role.SALESMAN
      ) as 'Admin' | 'Salesman';
      query = query.where({ role: roleValue });
    }

    // Status filter
    if (paginationDto?.status) {
      const statusValue = (
        paginationDto.status.toLowerCase() === 'inactive'
          ? UserStatus.INACTIVE
          : UserStatus.ACTIVE
      ) as 'Active' | 'Inactive';
      query = query.where({ status: statusValue });
    }

    const [users, totals] = await Promise.all([
      query
        .orderBy((u) => u.id.desc())
        .limit(limit)
        .offset(skip)
        .all(),
      query.aggregate((aggregate) => ({ count: aggregate.count() })),
    ]);

    const total = totals.count;
    const paginatedUsers = users.map((u) => this.sanitizeUser(u));

    return {
      data: paginatedUsers,
      meta: createPaginationMeta(total, page, limit),
    };
  }

  async deleteUser(id: string): Promise<{ success: boolean; message: string }> {
    const existing = await this.prisma.user.where({ id }).first();
    if (!existing || existing.isDeleted) {
      throw new NotFoundException(`User with id ${id} not found`);
    }

    // Soft delete: rename email to free the unique constraint and prevent identity collisions
    const deletedEmail = `deleted_${Date.now()}_${existing.email}`;
    await this.prisma.user.where({ id }).update({
      isDeleted: true,
      status: UserStatus.INACTIVE,
      email: deletedEmail,
    });

    return {
      success: true,
      message: `User with id ${id} deleted successfully`,
    };
  }

  async updateRefreshTokenHash(
    userId: string,
    hash: string | null,
  ): Promise<void> {
    await this.prisma.user
      .where({ id: userId })
      .update({ refreshTokenHash: hash });
  }

  async getRefreshTokenHash(userId: string): Promise<string | null> {
    const user = await this.prisma.user.where({ id: userId }).first();

    if (!user || user.isDeleted) {
      return null;
    }

    return user.refreshTokenHash;
  }

  async changePassword(id: string, dto: ChangePasswordDto): Promise<void> {
    const existingUser = await this.prisma.user.where({ id }).first();

    if (!existingUser || existingUser.isDeleted) {
      throw new NotFoundException(`User with id ${id} not found`);
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);

    // Update password and clear refresh token hash to revoke all active sessions
    await this.prisma.user.where({ id }).update({
      password: hashedPassword,
      refreshTokenHash: null,
    });
  }
}
