import { Module } from '@nestjs/common';
import { RbacController } from './rbac.controller';
import { RbacService } from './rbac.service';
import { PrismaModule } from '@/database';
import { SecurityModule } from '@/app/v1/security/security.module';

@Module({
  imports: [PrismaModule, SecurityModule],
  controllers: [RbacController],
  providers: [RbacService],
  exports: [RbacService],
})
export class RbacModule {}
