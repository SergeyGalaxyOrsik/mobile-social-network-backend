import { ApiProperty } from '@nestjs/swagger';

export class PartPresignResponseDto {
  @ApiProperty({ description: 'Presigned URL for PUT of this part body' })
  uploadUrl: string;

  @ApiProperty({ example: 3600 })
  expiresInSeconds: number;
}
