import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { POST_REACTION_TYPE_CODES } from '../domain/post-reaction.constants';

export class ReactionDeleteQueryDto {
  @ApiPropertyOptional({
    enum: POST_REACTION_TYPE_CODES,
    default: 'like',
    description: 'Reaction type to remove',
  })
  @IsOptional()
  @IsIn([...POST_REACTION_TYPE_CODES])
  reaction_type?: string;
}
