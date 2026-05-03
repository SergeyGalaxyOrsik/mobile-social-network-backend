import { ApiProperty } from '@nestjs/swagger';
import { CityResponseDto } from './city-response.dto';
import { PaginatedMetaDto } from './paginated-meta.dto';

export class CitiesListResponseDto {
  @ApiProperty({ type: [CityResponseDto] })
  items!: CityResponseDto[];

  @ApiProperty({ type: PaginatedMetaDto })
  meta!: PaginatedMetaDto;
}
