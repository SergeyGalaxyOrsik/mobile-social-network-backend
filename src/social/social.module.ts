import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ModerationModule } from '../moderation/moderation.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PostsModule } from '../posts/posts.module';
import { SocialGraphModule } from './social-graph.module';
import { SocialService } from './social.service';
import { UsersSocialController } from './users-social.controller';

@Module({
  imports: [
    SocialGraphModule,
    PostsModule,
    AuthModule,
    NotificationsModule,
    ModerationModule,
  ],
  controllers: [UsersSocialController],
  providers: [SocialService],
})
export class SocialModule {}
