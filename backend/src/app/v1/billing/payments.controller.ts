import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators';
import { AuthenticatedUser } from '@/common/interfaces';
import { BillingService } from './billing.service';
import { PaymentListQueryDto } from './billing.dto';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly billingService: BillingService) {}

  @Get()
  @ApiOperation({ summary: 'List payments' })
  async listPayments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaymentListQueryDto,
  ) {
    const data = await this.billingService.listPayments(user, query);
    return { message: 'Payments retrieved', ...data };
  }
}
