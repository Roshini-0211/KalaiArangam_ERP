import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Public } from '@/common/decorators';
import { FeePlanService } from './fee-plan.service';
import { CreateFeePlanDto } from './dto/create-fee-plan.dto';
import { UpdateFeePlanDto } from './dto/update-fee-plan.dto';

@Controller('fee-plans')
export class FeePlanController {
  constructor(private readonly feePlanService: FeePlanService) {}

  @Public()
  @Post()
  create(@Body() dto: CreateFeePlanDto) {
    return this.feePlanService.create(dto);
  }

  @Public()
  @Get()
  findAll(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('courseId') courseId?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: string,
  ) {
    return this.feePlanService.findAll({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 10,
      search,
      status,
      courseId,
      sortBy,
      sortDir,
    });
  }

  @Public()
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.feePlanService.findOne(id);
  }

  @Public()
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateFeePlanDto,
  ) {
    return this.feePlanService.update(id, dto);
  }

  @Public()
  @Post(':id/archive')
  archive(@Param('id') id: string) {
    return this.feePlanService.archive(id);
  }

  @Public()
  @Post(':id/restore')
  restore(@Param('id') id: string) {
    return this.feePlanService.restore(id);
  }

  @Public()
  @Post(':id/duplicate')
  duplicate(@Param('id') id: string) {
    return this.feePlanService.duplicate(id);
  }

  @Public()
  @Post(':id/activate')
  activate(@Param('id') id: string) {
    return this.feePlanService.update(id, { isActive: true });
  }

  @Public()
  @Post(':id/deactivate')
  deactivate(@Param('id') id: string) {
    return this.feePlanService.update(id, { isActive: false });
  }

  @Public()
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.feePlanService.remove(id);
  }

  @Public()
  @Post(':id/toggle-public')
  togglePublic(
    @Param('id') id: string,
    @Body('isPublic') isPublic: boolean,
  ) {
    return this.feePlanService.togglePublic(id, isPublic);
  }
}
