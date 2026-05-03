import { ApiProperty } from '@nestjs/swagger';

export class CityResponseDto {
  @ApiProperty({ example: '1' })
  cityId!: string;

  @ApiProperty({ example: 1 })
  countryId!: number;

  @ApiProperty({ example: 'Moscow' })
  name!: string;
}
