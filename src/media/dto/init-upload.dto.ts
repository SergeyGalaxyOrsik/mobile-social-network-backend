import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Min, MinLength } from 'class-validator';

export class InitUploadDto {
  @ApiProperty({
    example: 'image/jpeg',
    description: 'MIME type of the file (allowlisted image/* and video/*)',
  })
  @IsString()
  @MinLength(3)
  contentType: string;

  @ApiProperty({
    example: 1_048_576,
    description: 'Total file size in bytes',
  })
  @IsInt()
  @Min(1)
  fileSizeBytes: number;
}
