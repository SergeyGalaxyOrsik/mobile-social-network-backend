import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SocialGraphModule } from '../social/social-graph.module';
import { CommentLikesRepository } from './comment-likes.repository';
import { PostCommentsRepository } from './post-comments.repository';
import { PostReactionsRepository } from './post-reactions.repository';
import { PostsEngagementController } from './posts-engagement.controller';
import { PostsEngagementService } from './posts-engagement.service';
import { PostsController } from './posts.controller';
import { PostsRepository } from './posts.repository';
import { PostsService } from './posts.service';

@Module({
  imports: [AuthModule, MediaModule, SocialGraphModule, NotificationsModule],
  controllers: [PostsController, PostsEngagementController],
  providers: [
    PostsService,
    PostsRepository,
    PostsEngagementService,
    PostReactionsRepository,
    PostCommentsRepository,
    CommentLikesRepository,
  ],
  exports: [PostsService, PostsRepository],
})
export class PostsModule {}
