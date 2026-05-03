import { ApiProperty } from '@nestjs/swagger';

/** Offset pagination metadata returned with list endpoints. */
export class PaginatedMetaDto {
  @ApiProperty({ example: 1, minimum: 1 })
  page!: number;

  @ApiProperty({ example: 50, minimum: 1 })
  limit!: number;

  @ApiProperty({ example: 120 })
  total!: number;

  @ApiProperty({ example: 3 })
  totalPages!: number;
}
