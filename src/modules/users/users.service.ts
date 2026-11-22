import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import {
  PaginationDto,
  createPaginationMeta,
} from '../../common/dto/pagination.dto.js';
import type { PaginatedResult } from '../../common/interfaces/api-response.interface.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Models } from '../../prisma/contract.d.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';

export type UserEntity = Models.public_User;
export type SafeUser = Omit<UserEntity, 'password'>;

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

    if (existingUser && !existingUser.isDeleted) {
      throw new ConflictException(
        `User with email "${dto.email}" already exists`,
      );
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    const role = dto.role.toLowerCase() === 'admin' ? 'Admin' : 'Salesman';
    const status =
      dto.status?.toLowerCase() === 'inactive' ? 'Inactive' : 'Active';

    // If an inactive/soft-deleted record with same email exists, update and restore it
    if (existingUser && existingUser.isDeleted) {
      await this.prisma.user.where({ id: existingUser.id }).update({
        name: dto.name.trim(),
        password: hashedPassword,
        role,
        status,
        phone: dto.phone?.trim() ?? null,
        isDeleted: false,
      });
      const restored = await this.prisma.user
        .where({ id: existingUser.id })
        .first();
      return this.sanitizeUser(restored!);
    }

    const created = await this.prisma.user.create({
      name: dto.name.trim(),
      email: cleanEmail,
      password: hashedPassword,
      role,
      status,
      phone: dto.phone?.trim() ?? null,
      isDeleted: false,
    });

    return this.sanitizeUser(created);
  }

  async updateUser(id: number, dto: UpdateUserDto): Promise<SafeUser> {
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
        if (duplicate && !duplicate.isDeleted) {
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
        dto.role.toLowerCase() === 'admin' ? 'Admin' : 'Salesman';
    }

    if (dto.status !== undefined) {
      dataToUpdate.status =
        dto.status.toLowerCase() === 'inactive' ? 'Inactive' : 'Active';
    }

    if (dto.phone !== undefined) {
      dataToUpdate.phone = dto.phone?.trim() ?? null;
    }

    if (Object.keys(dataToUpdate).length > 0) {
      await this.prisma.user.where({ id }).update(dataToUpdate);
    }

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

  async findById(id: number): Promise<SafeUser> {
    const user = await this.prisma.user.where({ id }).first();

    if (!user || user.isDeleted) {
      throw new NotFoundException(`User with id ${id} not found`);
    }

    return this.sanitizeUser(user);
  }

  async getAllUsers(
    paginationDto?: PaginationDto,
  ): Promise<PaginatedResult<SafeUser>> {
    const page = paginationDto?.page ?? 1;
    const limit = paginationDto?.limit ?? 10;
    const skip = paginationDto?.skip ?? (page - 1) * limit;

    const [users, totals] = await Promise.all([
      this.prisma.user
        .where({ isDeleted: false })
        .orderBy((u) => u.id.desc())
        .limit(limit)
        .offset(skip)
        .all(),
      this.prisma.user.where({ isDeleted: false }).aggregate((aggregate) => ({
        count: aggregate.count(),
      })),
    ]);

    const total = totals.count;
    const paginatedUsers = users.map((u) => this.sanitizeUser(u));

    return {
      data: paginatedUsers,
      meta: createPaginationMeta(total, page, limit),
    };
  }

  async deleteUser(id: number): Promise<{ success: boolean; message: string }> {
    const existing = await this.prisma.user.where({ id }).first();
    if (!existing || existing.isDeleted) {
      throw new NotFoundException(`User with id ${id} not found`);
    }

    // Soft delete: flag as deleted without removing from DB
    await this.prisma.user.where({ id }).update({ isDeleted: true });

    return {
      success: true,
      message: `User with id ${id} deleted successfully`,
    };
  }
}
