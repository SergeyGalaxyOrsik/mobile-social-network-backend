import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import { CitiesListResponseDto } from './dto/cities-list-response.dto';
import { CitiesQueryDto } from './dto/cities-query.dto';
import { CountriesListResponseDto } from './dto/countries-list-response.dto';
import { LanguagesListResponseDto } from './dto/languages-list-response.dto';
import { ReferencePaginationQueryDto } from './dto/reference-pagination-query.dto';
import { ThemesListResponseDto } from './dto/themes-list-response.dto';
import { ReferenceService } from './reference.service';

@ApiTags('reference')
@Controller('reference')
export class ReferenceController {
  constructor(private readonly reference: ReferenceService) {}

  @Get('admin/test')
  @ApiOperation({ summary: 'Smoke test for reference catalog module' })
  @ApiOkResponse({ schema: { example: { ok: true } } })
  adminTest(): { ok: boolean } {
    return { ok: true };
  }

  @Get('countries')
  @ApiOperation({ summary: 'List countries (paginated, cached)' })
  @ApiOkResponse({ type: CountriesListResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid pagination',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  listCountries(
    @Query() query: ReferencePaginationQueryDto,
  ): Promise<CountriesListResponseDto> {
    return this.reference.listCountries(query);
  }

  @Get('cities')
  @ApiOperation({
    summary: 'List cities (paginated, optional country filter, cached)',
  })
  @ApiOkResponse({ type: CitiesListResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid query',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  listCities(@Query() query: CitiesQueryDto): Promise<CitiesListResponseDto> {
    return this.reference.listCities(query);
  }

  @Get('languages')
  @ApiOperation({ summary: 'List supported UI languages (cached)' })
  @ApiOkResponse({ type: LanguagesListResponseDto })
  listLanguages(): Promise<LanguagesListResponseDto> {
    return this.reference.listLanguages();
  }

  @Get('themes')
  @ApiOperation({ summary: 'List UI themes (cached)' })
  @ApiOkResponse({ type: ThemesListResponseDto })
  listThemes(): Promise<ThemesListResponseDto> {
    return this.reference.listThemes();
  }
}
