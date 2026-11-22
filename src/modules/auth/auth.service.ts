import { Injectable, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { SafeUser, UserEntity } from '../users/users.service.js';
import { UsersService } from '../users/users.service.js';
import { LoginDto } from './dto/login.dto.js';

interface RefreshTokenPayload {
  sub: number | string;
}

@Injectable()
export class AuthService {
  constructor(private readonly usersService: UsersService) {}

  private getSecrets() {
    const accessSecret =
      process.env.JWT_SECRET || 'shodesh_medicine_shop_jwt_secret_key_2024';
    const refreshSecret =
      process.env.JWT_REFRESH_SECRET ||
      'shodesh_medicine_shop_refresh_secret_key_2024';
    return { accessSecret, refreshSecret };
  }

  generateTokens(user: UserEntity | SafeUser) {
    const { accessSecret, refreshSecret } = this.getSecrets();

    const accessPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    };

    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
    };

    const accessToken = jwt.sign(accessPayload, accessSecret, {
      expiresIn: '15m', // Short-lived access token
    });

    const refreshToken = jwt.sign(refreshPayload, refreshSecret, {
      expiresIn: '7d', // Long-lived refresh token
    });

    return {
      accessToken,
      refreshToken,
    };
  }

  async login(loginDto: LoginDto) {
    const user = await this.usersService.findByEmail(loginDto.email);

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status === 'Inactive') {
      throw new UnauthorizedException(
        'Your account is inactive. Please contact the administrator.',
      );
    }

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = this.generateTokens(user);
    const sanitizedUser = this.usersService.sanitizeUser(user);

    return {
      ...tokens,
      user: sanitizedUser,
    };
  }

  async refresh(refreshToken: string) {
    const { refreshSecret } = this.getSecrets();

    let payload: RefreshTokenPayload;
    try {
      payload = jwt.verify(refreshToken, refreshSecret) as RefreshTokenPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const userId = Number(payload.sub);
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (user.status === 'Inactive') {
      throw new UnauthorizedException(
        'Your account is inactive. Please contact the administrator.',
      );
    }

    // Generate fresh access token and rotate refresh token
    const tokens = this.generateTokens(user);

    return {
      ...tokens,
      user,
    };
  }

  async getMe(userId: number) {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (user.status === 'Inactive') {
      throw new UnauthorizedException(
        'Your account is inactive. Please contact the administrator.',
      );
    }

    return { user };
  }

  logout() {
    return {
      success: true,
      message: 'Logged out successfully',
    };
  }
}
