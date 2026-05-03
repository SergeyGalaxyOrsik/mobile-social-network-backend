import { ApiProperty } from '@nestjs/swagger';

export class CountryResponseDto {
  @ApiProperty({ example: 1 })
  countryId!: number;

  @ApiProperty({ example: 'US' })
  isoAlpha2!: string;

  @ApiProperty({ example: 'USA', nullable: true })
  isoAlpha3!: string | null;

  @ApiProperty({ example: 'United States' })
  name!: string;

  @ApiProperty({ example: 10 })
  sortOrder!: number;
}
