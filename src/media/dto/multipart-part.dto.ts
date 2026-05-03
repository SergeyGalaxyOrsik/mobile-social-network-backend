import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Min } from 'class-validator';

export class MultipartPartDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  partNumber: number;

  @ApiProperty({
    example: '"d41d8cd98f00b204e9800998ecf8427e"',
    description:
      'ETag from the PUT response (include quotes if S3 returned them)',
  })
  @IsString()
  etag: string;
}
