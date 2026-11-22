import 'dotenv/config';

export const config = {
  app: {
    port: parseInt(process.env.PORT || '5000', 10),
    nodeEnv: process.env.NODE_ENV || 'development',
    isProduction: process.env.NODE_ENV === 'production',
  },
  jwt: {
    secret:
      process.env.JWT_SECRET || 'shodesh_medicine_shop_jwt_secret_key_2024',
    refreshSecret:
      process.env.JWT_REFRESH_SECRET ||
      'shodesh_medicine_shop_refresh_secret_key_2024',
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
    accessCookieMaxAge: 15 * 60 * 1000, // 15 minutes
    refreshCookieMaxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  },
  database: {
    url: process.env.DATABASE_URL || '',
  },
  cors: {
    origin: process.env.CORS_ORIGIN || true,
    credentials: true,
  },
} as const;

export type AppConfig = typeof config;
