import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator.js';
import { Auth } from '../../common/decorators/auth.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { JwtPayload } from '../../common/interfaces/auth.interface.js';
import { config } from '../../config/env.config.js';
import { AuthService } from './auth.service.js';
import {
  LoginResponseDto,
  LogoutResponseDto,
  MeResponseDto,
} from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login.dto.js';

export const ACCESS_TOKEN_COOKIE = 'accessToken';
export const REFRESH_TOKEN_COOKIE = 'refreshToken';

const getBaseCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: config.app.isProduction,
  sameSite: 'lax',
  path: '/',
});

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiEnvelope(LoginResponseDto)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(loginDto);

    // Set short-lived accessToken cookie
    res.cookie(ACCESS_TOKEN_COOKIE, result.accessToken, {
      ...getBaseCookieOptions(),
      maxAge: config.jwt.accessCookieMaxAge,
    });

    // Set long-lived refreshToken cookie
    res.cookie(REFRESH_TOKEN_COOKIE, result.refreshToken, {
      ...getBaseCookieOptions(),
      maxAge: config.jwt.refreshCookieMaxAge,
    });

    return {
      user: result.user,
      accessToken: result.accessToken,
    };
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiEnvelope(LoginResponseDto)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = req.cookies as Record<string, string> | undefined;
    const refreshToken = cookies?.[REFRESH_TOKEN_COOKIE];

    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is missing');
    }

    const result = await this.authService.refresh(refreshToken);

    // Set fresh accessToken cookie
    res.cookie(ACCESS_TOKEN_COOKIE, result.accessToken, {
      ...getBaseCookieOptions(),
      maxAge: config.jwt.accessCookieMaxAge,
    });

    // Rotate refreshToken cookie
    res.cookie(REFRESH_TOKEN_COOKIE, result.refreshToken, {
      ...getBaseCookieOptions(),
      maxAge: config.jwt.refreshCookieMaxAge,
    });

    return {
      user: result.user,
      accessToken: result.accessToken,
    };
  }

  @Auth()
  @ApiEnvelope(LogoutResponseDto)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(
    @CurrentUser() currentUser: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookieOptions = getBaseCookieOptions();

    // Clear both access and refresh cookies
    res.clearCookie(ACCESS_TOKEN_COOKIE, cookieOptions);
    res.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions);
    // Clear legacy cookie if present
    res.clearCookie('token', cookieOptions);

    return this.authService.logout(currentUser.sub);
  }

  @Auth()
  @ApiEnvelope(MeResponseDto)
  @Get('me')
  async getMe(@CurrentUser() currentUser: JwtPayload) {
    return this.authService.getMe(currentUser.sub);
  }
}
