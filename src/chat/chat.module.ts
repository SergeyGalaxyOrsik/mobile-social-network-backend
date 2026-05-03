import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaModule } from '../media/media.module';
import { SocialGraphModule } from '../social/social-graph.module';
import { ChatController } from './chat.controller';
import { ChatDirectRepository } from './chat-direct.repository';
import { ChatDirectService } from './chat-direct.service';
import { ChatGateway } from './chat.gateway';

@Module({
  imports: [AuthModule, MediaModule, SocialGraphModule],
  controllers: [ChatController],
  providers: [ChatGateway, ChatDirectService, ChatDirectRepository],
})
export class ChatModule {}
