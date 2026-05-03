import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import { ReferencePaginationQueryDto } from './reference-pagination-query.dto';

/** Query for listing cities with optional country filter and pagination. */
export class CitiesQueryDto extends ReferencePaginationQueryDto {
  @ApiPropertyOptional({
    example: 1,
    description: 'When set, only cities in this country_id are returned',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  countryId?: number;
}
