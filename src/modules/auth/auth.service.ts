import { Injectable, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserStatus } from '../../common/types/index.js';
import { config } from '../../config/env.config.js';
import type { SafeUser, UserEntity } from '../users/users.service.js';
import { UsersService } from '../users/users.service.js';
import { LoginDto } from './dto/login.dto.js';

interface RefreshTokenPayload {
  sub: string;
}

@Injectable()
export class AuthService {
  constructor(private readonly usersService: UsersService) {}

  generateTokens(user: UserEntity | SafeUser) {
    const accessPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    };

    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
    };

    const accessToken = jwt.sign(accessPayload, config.jwt.secret, {
      expiresIn: config.jwt.accessExpiresIn,
    });

    const refreshToken = jwt.sign(refreshPayload, config.jwt.refreshSecret, {
      expiresIn: config.jwt.refreshExpiresIn,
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

    if (user.status === (UserStatus.INACTIVE as string)) {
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

    // Store refresh token hash for rotation validation
    const refreshHash = bcrypt.hashSync(tokens.refreshToken, 10);
    await this.usersService.updateRefreshTokenHash(user.id, refreshHash);

    return {
      ...tokens,
      user: sanitizedUser,
    };
  }

  async refresh(refreshToken: string) {
    let payload: RefreshTokenPayload;
    try {
      payload = jwt.verify(
        refreshToken,
        config.jwt.refreshSecret,
      ) as RefreshTokenPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const userId = payload.sub;
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (user.status === (UserStatus.INACTIVE as string)) {
      throw new UnauthorizedException(
        'Your account is inactive. Please contact the administrator.',
      );
    }

    // Verify the refresh token hash matches the stored hash
    const storedHash = await this.usersService.getRefreshTokenHash(userId);
    if (!storedHash || !bcrypt.compareSync(refreshToken, storedHash)) {
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    // Generate fresh access token and rotate refresh token
    const tokens = this.generateTokens(user);

    // Store the new refresh token hash
    const newHash = bcrypt.hashSync(tokens.refreshToken, 10);
    await this.usersService.updateRefreshTokenHash(userId, newHash);

    return {
      ...tokens,
      user,
    };
  }

  async getMe(userId: string) {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (user.status === (UserStatus.INACTIVE as string)) {
      throw new UnauthorizedException(
        'Your account is inactive. Please contact the administrator.',
      );
    }

    return { user };
  }

  async logout(userId: string) {
    // Clear the refresh token hash to invalidate the session
    await this.usersService.updateRefreshTokenHash(userId, null);

    return {
      success: true,
      message: 'Logged out successfully',
    };
  }
}
