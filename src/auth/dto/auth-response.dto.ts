import { ApiProperty } from '@nestjs/swagger';

export class AuthUserViewDto {
  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ format: 'email' })
  email: string;

  @ApiProperty()
  username: string;

  @ApiProperty({ nullable: true, description: 'Public URL of avatar image' })
  avatarUrl: string | null;
}

export class AuthTokensResponseDto {
  @ApiProperty({ description: 'JWT access token (Bearer)' })
  accessToken: string;

  @ApiProperty({
    description: 'Opaque refresh token (store securely; send to POST /auth/refresh and /auth/logout)',
  })
  refreshToken: string;

  @ApiProperty({ type: AuthUserViewDto })
  user: AuthUserViewDto;
}
