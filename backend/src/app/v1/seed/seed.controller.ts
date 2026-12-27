import { Controller, Post, Get, Delete, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@/common/decorators';
import { SeedService } from './seed.service';

@ApiTags('seed')
@Controller('seed')
export class SeedController {
  constructor(private readonly seedService: SeedService) {}

  @Public()
  @Post('demo')
  @ApiOperation({ summary: 'Seed complete demo data (tenant, users, batches, schedules)' })
  seedDemo() {
    return this.seedService.seedDemo();
  }

  @Public()
  @Delete('reset')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove all demo data seeded via the seed API' })
  resetDemo() {
    return this.seedService.resetDemo();
  }

  @Public()
  @Get('status')
  @ApiOperation({ summary: 'Check if demo data has been seeded' })
  getStatus() {
    return this.seedService.getStatus();
  }
}
