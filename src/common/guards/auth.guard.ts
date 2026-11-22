import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';

export interface JwtPayload {
  sub: number | string;
  email: string;
  role: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException('Authentication token is missing');
    }

    const secret =
      process.env.JWT_SECRET || 'shodesh_medicine_shop_jwt_secret_key_2024';

    try {
      const decoded = jwt.verify(token, secret) as JwtPayload;
      request.user = decoded;
      return true;
    } catch {
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
    }
  }

  private extractToken(request: AuthenticatedRequest): string | null {
    // 1. Check Authorization header: Bearer <token>
    const authHeader = request.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      if (token) {
        return token;
      }
    }

    // 2. Check parsed cookies
    const cookies = request.cookies as Record<string, unknown> | undefined;
    if (cookies && typeof cookies === 'object') {
      if (typeof cookies.accessToken === 'string' && cookies.accessToken) {
        return cookies.accessToken;
      }
      if (typeof cookies.token === 'string' && cookies.token) {
        return cookies.token;
      }
    }

    // 3. Fallback: Parse raw Cookie header string
    const rawCookie = request.headers.cookie;
    if (typeof rawCookie === 'string') {
      const match = rawCookie.match(/(?:^|;\s*)(?:accessToken|token)=([^;]+)/);
      if (match?.[1]) {
        return decodeURIComponent(match[1]);
      }
    }

    return null;
  }
}
