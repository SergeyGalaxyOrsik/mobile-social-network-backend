import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class RefreshTokenBodyDto {
  @ApiProperty({
    description: 'Opaque refresh token returned by login or refresh',
    example: 'V1StGXR8_Z5jdHi6B-myT',
    minLength: 32,
  })
  @IsString()
  @MinLength(32)
  public readonly refreshToken: string;
}
