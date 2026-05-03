import { ApiProperty } from '@nestjs/swagger';

export class LanguageResponseDto {
  @ApiProperty({ example: 1 })
  languageId!: number;

  @ApiProperty({ example: 'en' })
  code!: string;

  @ApiProperty({ example: 'English' })
  nameEn!: string;

  @ApiProperty({ example: 'English', nullable: true })
  nameNative!: string | null;

  @ApiProperty({ example: false })
  isRtl!: boolean;

  @ApiProperty({ example: 0 })
  sortOrder!: number;
}
