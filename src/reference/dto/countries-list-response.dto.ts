import { ApiProperty } from '@nestjs/swagger';
import { CountryResponseDto } from './country-response.dto';
import { PaginatedMetaDto } from './paginated-meta.dto';

export class CountriesListResponseDto {
  @ApiProperty({ type: [CountryResponseDto] })
  items!: CountryResponseDto[];

  @ApiProperty({ type: PaginatedMetaDto })
  meta!: PaginatedMetaDto;
}
