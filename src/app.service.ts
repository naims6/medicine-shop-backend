import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service.js';

export interface ServiceStatus {
  status: 'up' | 'down';
  latencyMs: number;
  error?: string;
}

export interface HealthCheckResult {
  status: 'healthy' | 'degraded';
  uptime: number;
  timestamp: string;
  services: {
    database: ServiceStatus;
    memory: {
      heapUsedMB: number;
      rssMB: number;
    };
  };
}

@Injectable()
export class AppService {
  constructor(private readonly prisma: PrismaService) {}

  async checkDatabase(): Promise<ServiceStatus> {
    const startTime = Date.now();
    try {
      await this.prisma.user.select('id').first();
      return {
        status: 'up',
        latencyMs: Date.now() - startTime,
      };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Database check failed',
      };
    }
  }

  async getHealth(): Promise<HealthCheckResult> {
    const dbStatus = await this.checkDatabase();
    const isHealthy = dbStatus.status === 'up';
    const memory = process.memoryUsage();

    return {
      status: isHealthy ? 'healthy' : 'degraded',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      services: {
        database: dbStatus,
        memory: {
          heapUsedMB: Math.round(memory.heapUsed / 1024 / 1024),
          rssMB: Math.round(memory.rss / 1024 / 1024),
        },
      },
    };
  }
}
