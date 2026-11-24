import postgres, {
  type PostgresPoolOptions,
} from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import { config } from '../config/env.config.js';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

const poolOptions: PostgresPoolOptions = {
  max: config.database.poolSize,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000,
};

export function createDbClient() {
  return postgres({
    contract,
    url: config.database.url,
    poolOptions,
  });
}

export type DbClient = ReturnType<typeof createDbClient>;
