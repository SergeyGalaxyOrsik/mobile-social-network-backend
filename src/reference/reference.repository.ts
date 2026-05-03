import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import type {
  CityListItem,
  CountryListItem,
  LanguageListItem,
  PaginatedSlice,
  ThemeListItem,
} from './domain/reference-catalog.types';

type CountryQueryRow = {
  country_id: number;
  iso_alpha2: string;
  iso_alpha3: string | null;
  name: string;
  sort_order: number;
  full_count: string;
};

type CityQueryRow = {
  city_id: string;
  country_id: number;
  name: string;
  full_count: string;
};

type LanguageQueryRow = {
  language_id: number;
  code: string;
  name_en: string;
  name_native: string | null;
  is_rtl: boolean;
  sort_order: number;
};

type ThemeQueryRow = {
  theme_id: number;
  code: string;
  label: string;
  sort_order: number;
};

@Injectable()
export class ReferenceRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  async listCountriesPaginated(
    page: number,
    limit: number,
  ): Promise<PaginatedSlice<CountryListItem>> {
    const offset = (page - 1) * limit;
    const result = await this.pool.query<CountryQueryRow>(
      `
      SELECT
        country_id,
        iso_alpha2,
        iso_alpha3,
        name,
        sort_order,
        COUNT(*) OVER ()::bigint AS full_count
      FROM countries
      ORDER BY sort_order ASC, name ASC
      LIMIT $1 OFFSET $2
      `,
      [limit, offset],
    );
    const total =
      result.rows.length > 0 ? Number.parseInt(result.rows[0].full_count, 10) : 0;
    const items = result.rows.map((row) => this.mapCountry(row));
    return { items, total };
  }

  async listCitiesPaginated(params: {
    readonly page: number;
    readonly limit: number;
    readonly countryId?: number;
  }): Promise<PaginatedSlice<CityListItem>> {
    const offset = (params.page - 1) * params.limit;
    const result = await this.pool.query<CityQueryRow>(
      `
      SELECT
        city_id::text AS city_id,
        country_id,
        name,
        COUNT(*) OVER ()::bigint AS full_count
      FROM cities
      WHERE ($1::int IS NULL OR country_id = $1::int)
      ORDER BY country_id ASC, name ASC
      LIMIT $2 OFFSET $3
      `,
      [params.countryId ?? null, params.limit, offset],
    );
    const total =
      result.rows.length > 0 ? Number.parseInt(result.rows[0].full_count, 10) : 0;
    const items = result.rows.map((row) => this.mapCity(row));
    return { items, total };
  }

  async listLanguages(): Promise<readonly LanguageListItem[]> {
    const result = await this.pool.query<LanguageQueryRow>(
      `
      SELECT language_id, code, name_en, name_native, is_rtl, sort_order
      FROM languages
      ORDER BY sort_order ASC, code ASC
      `,
    );
    return result.rows.map((row) => ({
      languageId: row.language_id,
      code: row.code,
      nameEn: row.name_en,
      nameNative: row.name_native,
      isRtl: row.is_rtl,
      sortOrder: row.sort_order,
    }));
  }

  async listThemes(): Promise<readonly ThemeListItem[]> {
    const result = await this.pool.query<ThemeQueryRow>(
      `
      SELECT theme_id, code, label, sort_order
      FROM themes
      ORDER BY sort_order ASC, code ASC
      `,
    );
    return result.rows.map((row) => ({
      themeId: row.theme_id,
      code: row.code,
      label: row.label,
      sortOrder: row.sort_order,
    }));
  }

  private mapCountry(row: CountryQueryRow): CountryListItem {
    return {
      countryId: row.country_id,
      isoAlpha2: row.iso_alpha2,
      isoAlpha3: row.iso_alpha3,
      name: row.name,
      sortOrder: row.sort_order,
    };
  }

  private mapCity(row: CityQueryRow): CityListItem {
    return {
      cityId: row.city_id,
      countryId: row.country_id,
      name: row.name,
    };
  }
}
