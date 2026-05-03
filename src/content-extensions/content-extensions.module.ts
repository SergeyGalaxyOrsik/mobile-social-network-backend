import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PostsModule } from '../posts/posts.module';
import { SocialGraphModule } from '../social/social-graph.module';
import { ContentViewsRepository } from './content-views.repository';
import { ContentViewsService } from './content-views.service';
import { CustomTagsController } from './custom-tags.controller';
import { CustomTagsService } from './custom-tags.service';
import { DraftPostsController } from './draft-posts.controller';
import { DraftPostsRepository } from './draft-posts.repository';
import { DraftPostsService } from './draft-posts.service';
import { PostViewsController } from './post-views.controller';
import { SavedPostsController } from './saved-posts.controller';
import { SavedPostsRepository } from './saved-posts.repository';
import { SavedPostsService } from './saved-posts.service';
import { TagsCustomRepository } from './tags-custom.repository';

@Module({
  imports: [
    AuthModule,
    PostsModule,
    MediaModule,
    SocialGraphModule,
    NotificationsModule,
  ],
  controllers: [
    SavedPostsController,
    DraftPostsController,
    CustomTagsController,
    PostViewsController,
  ],
  providers: [
    SavedPostsRepository,
    SavedPostsService,
    DraftPostsRepository,
    DraftPostsService,
    ContentViewsRepository,
    ContentViewsService,
    TagsCustomRepository,
    CustomTagsService,
  ],
})
export class ContentExtensionsModule {}
