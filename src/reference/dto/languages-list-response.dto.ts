import { ApiProperty } from '@nestjs/swagger';
import { LanguageResponseDto } from './language-response.dto';

/** Full languages catalog (small set; no pagination). */
export class LanguagesListResponseDto {
  @ApiProperty({ type: [LanguageResponseDto] })
  items!: LanguageResponseDto[];
}
