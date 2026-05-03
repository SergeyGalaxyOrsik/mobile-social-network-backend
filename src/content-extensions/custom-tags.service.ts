import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { FeedQueryDto } from '../posts/dto/feed-query.dto';
import { TagsCustomRepository } from './tags-custom.repository';
import type { CreateCustomTagDto } from './dto/create-custom-tag.dto';
import type { UpdateCustomTagDto } from './dto/update-custom-tag.dto';
import type {
  CustomTagResponseDto,
  CustomTagsListResponseDto,
} from './dto/custom-tag-response.dto';

/**
 * User-scoped labels distinct from global `hashtags`.
 */
@Injectable()
export class CustomTagsService {
  constructor(private readonly tags: TagsCustomRepository) {}

  private mapRow(r: {
    tag_id: string;
    user_id: string;
    name: string;
    created_at: Date;
  }): CustomTagResponseDto {
    return {
      tag_id: r.tag_id,
      user_id: r.user_id,
      name: r.name,
      created_at: r.created_at.toISOString(),
    };
  }

  public async listTags(
    userId: string,
    query: FeedQueryDto,
  ): Promise<CustomTagsListResponseDto> {
    const limit = query.limit ?? 100;
    const offset = query.offset ?? 0;
    const { rows, total } = await this.tags.listByUserId(userId, limit, offset);
    return { items: rows.map((r) => this.mapRow(r)), total };
  }

  public async createTag(
    userId: string,
    dto: CreateCustomTagDto,
  ): Promise<CustomTagResponseDto> {
    try {
      const row = await this.tags.createTag(userId, dto.name);
      return this.mapRow(row);
    } catch (e: unknown) {
      if (this.isUniqueViolation(e)) {
        throw new ConflictException('A tag with this name already exists');
      }
      throw e;
    }
  }

  public async updateTag(
    userId: string,
    tagId: string,
    dto: UpdateCustomTagDto,
  ): Promise<CustomTagResponseDto> {
    if (dto.name === undefined) {
      const cur = await this.tags.findTagByIdForUser(tagId, userId);
      if (!cur) {
        throw new NotFoundException('Tag not found');
      }
      return this.mapRow(cur);
    }
    try {
      const row = await this.tags.updateTagName(tagId, userId, dto.name);
      if (!row) {
        throw new NotFoundException('Tag not found');
      }
      return this.mapRow(row);
    } catch (e: unknown) {
      if (this.isUniqueViolation(e)) {
        throw new ConflictException('A tag with this name already exists');
      }
      throw e;
    }
  }

  public async deleteTag(userId: string, tagId: string): Promise<void> {
    const ok = await this.tags.deleteTag(tagId, userId);
    if (!ok) {
      throw new NotFoundException('Tag not found');
    }
  }

  public async assignTagToSavedPost(params: {
    readonly userId: string;
    readonly postId: string;
    readonly tagId: string;
  }): Promise<void> {
    const tag = await this.tags.findTagByIdForUser(params.tagId, params.userId);
    if (!tag) {
      throw new NotFoundException('Tag not found');
    }
    try {
      await this.tags.assignTagToSavedPost(params);
    } catch (e: unknown) {
      if (this.isForeignKeyViolation(e)) {
        throw new NotFoundException('Save this post before assigning tags');
      }
      throw e;
    }
  }

  public async removeTagFromSavedPost(params: {
    readonly userId: string;
    readonly postId: string;
    readonly tagId: string;
  }): Promise<void> {
    const removed = await this.tags.removeTagFromSavedPost(params);
    if (!removed) {
      throw new NotFoundException('Assignment not found');
    }
  }

  private isUniqueViolation(e: unknown): boolean {
    return (
      typeof e === 'object' &&
      e !== null &&
      'code' in e &&
      (e as { code: string }).code === '23505'
    );
  }

  private isForeignKeyViolation(e: unknown): boolean {
    return (
      typeof e === 'object' &&
      e !== null &&
      'code' in e &&
      (e as { code: string }).code === '23503'
    );
  }
}
