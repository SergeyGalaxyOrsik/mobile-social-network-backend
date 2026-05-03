import { ApiProperty } from '@nestjs/swagger';

export class ThemeResponseDto {
  @ApiProperty({ example: 1 })
  themeId!: number;

  @ApiProperty({ example: 'system' })
  code!: string;

  @ApiProperty({ example: 'System' })
  label!: string;

  @ApiProperty({ example: 0 })
  sortOrder!: number;
}
