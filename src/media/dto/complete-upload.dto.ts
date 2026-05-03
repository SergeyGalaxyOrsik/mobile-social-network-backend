import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { MultipartPartDto } from './multipart-part.dto';

export class CompleteUploadDto {
  @ApiPropertyOptional({
    type: [MultipartPartDto],
    description:
      'Required for multipart uploads: one entry per uploaded part with partNumber and etag',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MultipartPartDto)
  parts?: MultipartPartDto[];
}
