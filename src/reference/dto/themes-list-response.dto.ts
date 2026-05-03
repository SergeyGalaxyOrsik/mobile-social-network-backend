import { ApiProperty } from '@nestjs/swagger';
import { ThemeResponseDto } from './theme-response.dto';

/** Full themes catalog (small set; no pagination). */
export class ThemesListResponseDto {
  @ApiProperty({ type: [ThemeResponseDto] })
  items!: ThemeResponseDto[];
}
