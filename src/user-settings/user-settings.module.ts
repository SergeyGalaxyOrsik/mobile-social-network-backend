import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { UserSettingsController } from './user-settings.controller';
import { UserSettingsRepository } from './user-settings.repository';
import { UserSettingsService } from './user-settings.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [UserSettingsController],
  providers: [UserSettingsRepository, UserSettingsService],
  exports: [UserSettingsService, UserSettingsRepository],
})
export class UserSettingsModule {}
