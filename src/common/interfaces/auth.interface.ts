import type { Request } from 'express';

export interface JwtPayload {
  sub: number | string;
  email: string;
  role: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}
