import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import type { JwtPayload } from '../../common/interfaces/auth.interface.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  logout() {
    return this.authService.logout();
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async getMe(@CurrentUser() currentUser: JwtPayload) {
    return this.authService.getMe(Number(currentUser.sub));
  }

  @Get('profile')
  @UseGuards(AuthGuard)
  async getProfile(@CurrentUser() currentUser: JwtPayload) {
    return this.authService.getMe(Number(currentUser.sub));
  }
}
