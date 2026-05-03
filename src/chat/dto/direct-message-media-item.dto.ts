import { ApiProperty } from '@nestjs/swagger';

export class DirectMessageMediaItemDto {
  @ApiProperty({ format: 'uuid' })
  public media_id!: string;

  @ApiProperty({ example: 'https://example.com/object-key' })
  public url!: string;

  @ApiProperty({ example: 'image/jpeg' })
  public content_type!: string;
}
