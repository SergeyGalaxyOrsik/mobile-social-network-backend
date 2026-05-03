import { ApiProperty } from '@nestjs/swagger';

export class CustomTagResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly tag_id!: string;

  @ApiProperty({ format: 'uuid' })
  public readonly user_id!: string;

  @ApiProperty()
  public readonly name!: string;

  @ApiProperty({ format: 'date-time' })
  public readonly created_at!: string;
}

export class CustomTagsListResponseDto {
  @ApiProperty({ type: [CustomTagResponseDto] })
  public readonly items!: CustomTagResponseDto[];

  @ApiProperty()
  public readonly total!: number;
}
