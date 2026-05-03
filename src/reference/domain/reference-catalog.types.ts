/** Read model for a country row (public catalog). */
export type CountryListItem = {
  readonly countryId: number;
  readonly isoAlpha2: string;
  readonly isoAlpha3: string | null;
  readonly name: string;
  readonly sortOrder: number;
};

/** Read model for a city row (public catalog). */
export type CityListItem = {
  readonly cityId: string;
  readonly countryId: number;
  readonly name: string;
};

/** Read model for a language row (public catalog). */
export type LanguageListItem = {
  readonly languageId: number;
  readonly code: string;
  readonly nameEn: string;
  readonly nameNative: string | null;
  readonly isRtl: boolean;
  readonly sortOrder: number;
};

/** Read model for a UI theme row (public catalog). */
export type ThemeListItem = {
  readonly themeId: number;
  readonly code: string;
  readonly label: string;
  readonly sortOrder: number;
};

/** Paginated slice with total count for OFFSET pagination. */
export type PaginatedSlice<T> = {
  readonly items: readonly T[];
  readonly total: number;
};
