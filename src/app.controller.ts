import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AppService, HealthCheckResult } from './app.service.js';

@ApiTags('System')
@SkipThrottle()
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('health')
  @ApiOperation({ summary: 'Get system health, uptime, and database status' })
  async getHealth(): Promise<HealthCheckResult> {
    return this.appService.getHealth();
  }

  @Get()
  @ApiOperation({ summary: 'Get system health (root alias)' })
  async getRoot(): Promise<HealthCheckResult> {
    return this.appService.getHealth();
  }
}
