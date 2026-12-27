import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '@/common/decorators';
import { RolesGuard } from '@/common/guards';
import { CurrentUser } from '@/common/decorators';
import { AuthenticatedUser } from '@/common/interfaces';
import { RevenueService } from './revenue.service';
import { RevenueQueryDto, ExportFormat } from './revenue.dto';

@ApiTags('revenue')
@ApiBearerAuth()
@Controller('revenue')
export class RevenueController {
  constructor(private readonly revenueService: RevenueService) {}

  @Get('dashboard')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  @ApiOperation({ summary: 'Get revenue dashboard with aggregated stats' })
  dashboard(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: RevenueQueryDto,
  ) {
    return this.revenueService.getDashboard(user, query);
  }

  @Get('by-branch')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  @ApiOperation({ summary: 'Get revenue breakdown by branch' })
  byBranch(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: RevenueQueryDto,
  ) {
    return this.revenueService.getRevenueByBranch(user, query);
  }

  @Get('by-type')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  @ApiOperation({ summary: 'Get revenue breakdown by payment type' })
  byType(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: RevenueQueryDto,
  ) {
    return this.revenueService.getRevenueByType(user, query);
  }

  @Get('trend')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  @ApiOperation({ summary: 'Get revenue trend data' })
  @ApiQuery({ name: 'groupBy', required: false, enum: ['day', 'week', 'month', 'year'] })
  trend(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: RevenueQueryDto,
  ) {
    return this.revenueService.getRevenueTrend(user, query);
  }

  @Get('export')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  @ApiOperation({ summary: 'Export revenue data' })
  @ApiQuery({ name: 'format', required: false, enum: ExportFormat })
  export(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: RevenueQueryDto,
  ) {
    return this.revenueService.exportRevenue(user, query);
  }

  @Get('payment-stats')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.BRANCH_MANAGER)
  @UseGuards(RolesGuard)
  @ApiOperation({ summary: 'Get payment transaction statistics' })
  paymentStats(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: RevenueQueryDto,
  ) {
    return this.revenueService.getPaymentStats(user, query);
  }
}
