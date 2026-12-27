import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Patch,
} from '@nestjs/common';
import { InvoiceService } from './invoice.service';
import { CreateInvoiceDto, UpdateInvoiceDto, InvoiceQueryDto } from './dto/invoice.dto';

@Controller('invoices')
export class InvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  @Post()
  create(@Body() dto: CreateInvoiceDto) {
    return this.invoiceService.create(dto);
  }

  @Get()
  findAll(@Query() query: InvoiceQueryDto) {
    return this.invoiceService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.invoiceService.findOne(id);
  }

  @Post(':id/send')
  send(@Param('id') id: string) {
    return this.invoiceService.send(id);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string) {
    return this.invoiceService.cancel(id);
  }

  @Post(':id/partial-pay')
  markPartial(
    @Param('id') id: string,
    @Body('amount') amount: number,
  ) {
    return this.invoiceService.markPartial(id, amount);
  }

  @Get(':id/download')
  download(@Param('id') id: string) {
    return this.invoiceService.download(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateInvoiceDto) {
    return this.invoiceService.update(id, dto);
  }

  @Get(':id/balance')
  getBalance(@Param('id') id: string) {
    return this.invoiceService.getBalance(id);
  }
}
