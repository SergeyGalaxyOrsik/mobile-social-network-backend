import { Injectable } from '@nestjs/common';
import type {
  CityListItem,
  CountryListItem,
  LanguageListItem,
  PaginatedSlice,
  ThemeListItem,
} from './domain/reference-catalog.types';
import type { CitiesListResponseDto } from './dto/cities-list-response.dto';
import type { CitiesQueryDto } from './dto/cities-query.dto';
import type { CountriesListResponseDto } from './dto/countries-list-response.dto';
import type { CountryResponseDto } from './dto/country-response.dto';
import type { CityResponseDto } from './dto/city-response.dto';
import type { LanguageResponseDto } from './dto/language-response.dto';
import type { LanguagesListResponseDto } from './dto/languages-list-response.dto';
import type { ReferencePaginationQueryDto } from './dto/reference-pagination-query.dto';
import type { ThemeResponseDto } from './dto/theme-response.dto';
import type { ThemesListResponseDto } from './dto/themes-list-response.dto';
import { ReferenceRepository } from './reference.repository';

type CacheEntry<T> = {
  readonly expiresAt: number;
  readonly value: T;
};

/**
 * Public read-only catalog with short TTL in-memory cache (no extra deps).
 * Suitable for rarely changing reference data; scale-out replicas each hold a cache slice.
 */
@Injectable()
export class ReferenceService {
  private readonly cacheTtlMs = 300_000;
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  constructor(private readonly repository: ReferenceRepository) {}

  async listCountries(
    query: ReferencePaginationQueryDto,
  ): Promise<CountriesListResponseDto> {
    const key = `countries:${query.page}:${query.limit}`;
    const cached = this.readCache<CountriesListResponseDto>(key);
    if (cached !== null) {
      return cached;
    }
    const slice = await this.repository.listCountriesPaginated(query.page, query.limit);
    const body = this.buildCountriesResponse(slice, query.page, query.limit);
    this.writeCache(key, body);
    return body;
  }

  async listCities(query: CitiesQueryDto): Promise<CitiesListResponseDto> {
    const key = `cities:${query.countryId ?? 'all'}:${query.page}:${query.limit}`;
    const cached = this.readCache<CitiesListResponseDto>(key);
    if (cached !== null) {
      return cached;
    }
    const slice = await this.repository.listCitiesPaginated({
      page: query.page,
      limit: query.limit,
      countryId: query.countryId,
    });
    const body = this.buildCitiesResponse(slice, query.page, query.limit);
    this.writeCache(key, body);
    return body;
  }

  async listLanguages(): Promise<LanguagesListResponseDto> {
    const key = 'languages:all';
    const cached = this.readCache<LanguagesListResponseDto>(key);
    if (cached !== null) {
      return cached;
    }
    const rows = await this.repository.listLanguages();
    const body: LanguagesListResponseDto = {
      items: rows.map((row) => this.toLanguageDto(row)),
    };
    this.writeCache(key, body);
    return body;
  }

  async listThemes(): Promise<ThemesListResponseDto> {
    const key = 'themes:all';
    const cached = this.readCache<ThemesListResponseDto>(key);
    if (cached !== null) {
      return cached;
    }
    const rows = await this.repository.listThemes();
    const body: ThemesListResponseDto = {
      items: rows.map((row) => this.toThemeDto(row)),
    };
    this.writeCache(key, body);
    return body;
  }

  private buildCountriesResponse(
    slice: PaginatedSlice<CountryListItem>,
    page: number,
    limit: number,
  ): CountriesListResponseDto {
    return {
      items: slice.items.map((row) => this.toCountryDto(row)),
      meta: this.buildMeta(slice.total, page, limit),
    };
  }

  private buildCitiesResponse(
    slice: PaginatedSlice<CityListItem>,
    page: number,
    limit: number,
  ): CitiesListResponseDto {
    return {
      items: slice.items.map((row) => this.toCityDto(row)),
      meta: this.buildMeta(slice.total, page, limit),
    };
  }

  private buildMeta(total: number, page: number, limit: number) {
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return { page, limit, total, totalPages };
  }

  private toCountryDto(row: CountryListItem): CountryResponseDto {
    return {
      countryId: row.countryId,
      isoAlpha2: row.isoAlpha2,
      isoAlpha3: row.isoAlpha3,
      name: row.name,
      sortOrder: row.sortOrder,
    };
  }

  private toCityDto(row: CityListItem): CityResponseDto {
    return {
      cityId: row.cityId,
      countryId: row.countryId,
      name: row.name,
    };
  }

  private toLanguageDto(row: LanguageListItem): LanguageResponseDto {
    return {
      languageId: row.languageId,
      code: row.code,
      nameEn: row.nameEn,
      nameNative: row.nameNative,
      isRtl: row.isRtl,
      sortOrder: row.sortOrder,
    };
  }

  private toThemeDto(row: ThemeListItem): ThemeResponseDto {
    return {
      themeId: row.themeId,
      code: row.code,
      label: row.label,
      sortOrder: row.sortOrder,
    };
  }

  private readCache<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) {
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private writeCache<T>(key: string, value: T): void {
    this.cache.set(key, { expiresAt: Date.now() + this.cacheTtlMs, value });
  }
}
