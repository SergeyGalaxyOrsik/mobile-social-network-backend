import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class RegisterPushTokenDto {
  @ApiProperty({ description: 'FCM registration token from the client SDK' })
  @IsString()
  @MinLength(10)
  public readonly fcm_token!: string;

  @ApiPropertyOptional({ enum: ['ios', 'android', 'web'] })
  @IsOptional()
  @IsString()
  @IsIn(['ios', 'android', 'web'])
  public readonly platform?: 'ios' | 'android' | 'web';
}
