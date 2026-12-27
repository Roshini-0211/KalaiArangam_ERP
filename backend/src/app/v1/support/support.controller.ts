import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators';
import { AuthenticatedUser } from '@/common/interfaces';
import { SupportService } from './support.service';
import { CreateTicketDto, QueryTicketDto, UpdateTicketStatusDto, AddTicketMessageDto } from './dto/support.dto';

@ApiTags('support')
@ApiBearerAuth()
@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post('tickets')
  createTicket(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTicketDto) {
    return this.supportService.createTicket(user, dto);
  }

  @Get('tickets')
  listTickets(@CurrentUser() user: AuthenticatedUser, @Query() query: QueryTicketDto) {
    return this.supportService.listTickets(user, query);
  }

  @Get('tickets/stats')
  getStats(@CurrentUser() user: AuthenticatedUser) {
    return this.supportService.getStats(user);
  }

  @Get('tickets/:id')
  getTicket(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.supportService.getTicket(user, id);
  }

  @Post('tickets/:id/messages')
  addMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddTicketMessageDto,
  ) {
    return this.supportService.addMessage(user, id, dto);
  }

  @Patch('tickets/:id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTicketStatusDto,
  ) {
    return this.supportService.updateStatus(user, id, dto);
  }

  @Get('categories')
  getCategories() {
    return this.supportService.getCategories();
  }
}
