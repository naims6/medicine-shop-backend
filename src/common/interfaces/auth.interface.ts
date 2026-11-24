import type { Request } from 'express';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}
