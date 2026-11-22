import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Models } from '../../prisma/contract.d.js';
import { CreateUserDto } from './dto/create-user.dto.js';

export type UserEntity = Models.public_User;
export type SafeUser = Omit<UserEntity, 'password'>;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private sanitizeUser(user: UserEntity): SafeUser {
    const sanitizedUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      phone: user.phone,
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
    const role = dto.role.toLowerCase() === 'admin' ? 'Admin' : 'Salesman';
    const status =
      dto.status?.toLowerCase() === 'inactive' ? 'Inactive' : 'Active';

    const created = await this.prisma.user.create({
      name: dto.name.trim(),
      email: cleanEmail,
      password: hashedPassword,
      role,
      status,
      phone: dto.phone?.trim() ?? null,
    });

    return this.sanitizeUser(created);
  }

  async findByEmail(email: string): Promise<UserEntity | null> {
    const cleanEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.where({ email: cleanEmail }).first();

    return user ?? null;
  }

  async findById(id: number): Promise<SafeUser> {
    const user = await this.prisma.user.where({ id }).first();

    if (!user) {
      throw new NotFoundException(`User with id ${id} not found`);
    }

    return this.sanitizeUser(user);
  }

  async getAllUsers(): Promise<SafeUser[]> {
    const users = await this.prisma.user.all();
    return users.map((u) => this.sanitizeUser(u));
  }
}
