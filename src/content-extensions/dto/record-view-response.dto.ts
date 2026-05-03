import { ApiProperty } from '@nestjs/swagger';

export class RecordViewResponseDto {
  @ApiProperty({
    description:
      'Whether a deduped row exists for this user/post (always true when JWT present and insert ran)',
  })
  public readonly recorded!: boolean;

  @ApiProperty({
    description: 'Approximate distinct authenticated viewers for this post',
  })
  public readonly distinct_viewers!: number;
}
