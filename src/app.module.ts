import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { MediaModule } from './media/media.module';
import { PostsModule } from './posts/posts.module';
import { StorageModule } from './storage/storage.module';
import { SocialModule } from './social/social.module';
import { UserModule } from './user/user.module';
import { ChatModule } from './chat/chat.module';
import { UserSettingsModule } from './user-settings/user-settings.module';
import { ModerationModule } from './moderation/moderation.module';
import { ReferenceModule } from './reference/reference.module';
import { ContentExtensionsModule } from './content-extensions/content-extensions.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    StorageModule,
    AuthModule,
    MediaModule,
    PostsModule,
    UserModule,
    ReferenceModule,
    UserSettingsModule,
    SocialModule,
    ChatModule,
    ModerationModule,
    ContentExtensionsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
