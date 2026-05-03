import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ReferenceController } from './reference.controller';
import { ReferenceRepository } from './reference.repository';
import { ReferenceService } from './reference.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ReferenceController],
  providers: [ReferenceRepository, ReferenceService],
  exports: [ReferenceService, ReferenceRepository],
})
export class ReferenceModule {}
