import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Public } from '@/common/decorators';
import { CatalogService } from './catalog.service';
import { CatalogInquiryDto } from './dto/catalog.dto';

@Public()
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get(':slug/classes')
  getPublicFeePlans(@Param('slug') slug: string) {
    return this.catalogService.getPublicFeePlans(slug);
  }

  @Get(':slug/classes/:planId')
  getPublicFeePlanDetail(
    @Param('slug') slug: string,
    @Param('planId') planId: string,
  ) {
    return this.catalogService.getPublicFeePlanDetail(slug, planId);
  }

  @Post(':slug/inquiry')
  submitInquiry(
    @Param('slug') slug: string,
    @Body() dto: CatalogInquiryDto,
  ) {
    return this.catalogService.submitInquiry(slug, dto);
  }
}
