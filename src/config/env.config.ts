import 'dotenv/config';

function validateEnv(): void {
  const requiredEnvVars = [
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'DATABASE_URL',
  ] as const;

  const missing = requiredEnvVars.filter((key) => !process.env[key]?.trim());

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}`,
    );
  }

  const port = parseInt(process.env.PORT || '5000', 10);
  if (Number.isNaN(port)) {
    throw new Error('Environment variable PORT must be a valid number');
  }

  if (
    process.env.NODE_ENV === 'production' &&
    !process.env.CORS_ORIGIN?.trim()
  ) {
    throw new Error(
      'CORS_ORIGIN must be set explicitly in production. ' +
        'Example: CORS_ORIGIN=https://your-frontend.com',
    );
  }
}

validateEnv();

export const config = {
  app: {
    port: parseInt(process.env.PORT || '5000', 10),
    nodeEnv: process.env.NODE_ENV || 'development',
    isProduction: process.env.NODE_ENV === 'production',
  },
  jwt: {
    secret: process.env.JWT_SECRET as string,
    refreshSecret: process.env.JWT_REFRESH_SECRET as string,
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
    accessCookieMaxAge: 15 * 60 * 1000, // 15 minutes
    refreshCookieMaxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  },
  database: {
    url: process.env.DATABASE_URL as string,
    poolSize: parseInt(process.env.DB_POOL_SIZE as string),
  },
  cors: {
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
      : ['http://localhost:3000'],
    credentials: true,
  },
} as const;

export type AppConfig = typeof config;
