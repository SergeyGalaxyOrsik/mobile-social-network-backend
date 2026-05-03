-- Справочники гео и UI (DATABASE.md §1.9, план фаза 10): themes, languages, countries, cities;
-- user_settings.theme/language → FK; profiles.city_id.

CREATE TABLE IF NOT EXISTS themes (
  theme_id SMALLSERIAL PRIMARY KEY,
  code VARCHAR(32) NOT NULL,
  label VARCHAR(128) NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,

  CONSTRAINT uq_themes_code UNIQUE (code)
);

INSERT INTO themes (code, label, sort_order) VALUES
  ('system', 'System', 0),
  ('light', 'Light', 1),
  ('dark', 'Dark', 2)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS languages (
  language_id SMALLSERIAL PRIMARY KEY,
  code VARCHAR(16) NOT NULL,
  name_en VARCHAR(128) NOT NULL,
  name_native VARCHAR(128),
  is_rtl BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order SMALLINT NOT NULL DEFAULT 0,

  CONSTRAINT uq_languages_code UNIQUE (code)
);

INSERT INTO languages (code, name_en, name_native, is_rtl, sort_order) VALUES
  ('en', 'English', 'English', FALSE, 0),
  ('ru', 'Russian', 'Русский', FALSE, 1)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS countries (
  country_id SERIAL PRIMARY KEY,
  iso_alpha2 VARCHAR(2) NOT NULL,
  iso_alpha3 VARCHAR(3),
  name VARCHAR(128) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,

  CONSTRAINT uq_countries_iso_alpha2 UNIQUE (iso_alpha2),
  CONSTRAINT uq_countries_iso_alpha3 UNIQUE (iso_alpha3)
);

INSERT INTO countries (iso_alpha2, iso_alpha3, name, sort_order) VALUES
  ('US', 'USA', 'United States', 10),
  ('GB', 'GBR', 'United Kingdom', 20),
  ('RU', 'RUS', 'Russia', 30),
  ('DE', 'DEU', 'Germany', 40),
  ('FR', 'FRA', 'France', 50)
ON CONFLICT (iso_alpha2) DO NOTHING;

CREATE TABLE IF NOT EXISTS cities (
  city_id BIGSERIAL PRIMARY KEY,
  country_id INT NOT NULL REFERENCES countries (country_id) ON DELETE RESTRICT,
  name VARCHAR(200) NOT NULL,

  CONSTRAINT uq_cities_country_name UNIQUE (country_id, name)
);

CREATE INDEX IF NOT EXISTS idx_cities_country_id ON cities (country_id);

INSERT INTO cities (country_id, name)
SELECT c.country_id, v.name
FROM countries c
CROSS JOIN (VALUES
  ('US', 'New York'),
  ('US', 'Los Angeles'),
  ('GB', 'London'),
  ('RU', 'Moscow'),
  ('RU', 'Saint Petersburg'),
  ('DE', 'Berlin'),
  ('FR', 'Paris')
) AS v(iso2, name)
WHERE c.iso_alpha2 = v.iso2
ON CONFLICT (country_id, name) DO NOTHING;

ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS theme_id SMALLINT REFERENCES themes (theme_id);
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS language_id SMALLINT REFERENCES languages (language_id);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_settings'
      AND column_name = 'theme'
  ) THEN
    UPDATE user_settings us
    SET theme_id = t.theme_id
    FROM themes t
    WHERE us.theme_id IS NULL
      AND t.code = us.theme;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_settings'
      AND column_name = 'language'
  ) THEN
    UPDATE user_settings us
    SET language_id = l.language_id
    FROM languages l
    WHERE us.language_id IS NULL
      AND l.code = us.language;
  END IF;
END $$;

UPDATE user_settings
SET language_id = (SELECT language_id FROM languages WHERE code = 'en' LIMIT 1)
WHERE language_id IS NULL;

UPDATE user_settings
SET theme_id = (SELECT theme_id FROM themes WHERE code = 'system' LIMIT 1)
WHERE theme_id IS NULL;

ALTER TABLE user_settings ALTER COLUMN theme_id SET NOT NULL;
ALTER TABLE user_settings ALTER COLUMN language_id SET NOT NULL;

ALTER TABLE user_settings DROP CONSTRAINT IF EXISTS chk_user_settings_theme;
ALTER TABLE user_settings DROP COLUMN IF EXISTS theme;
ALTER TABLE user_settings DROP COLUMN IF EXISTS language;

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS city_id BIGINT REFERENCES cities (city_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_city_id ON profiles (city_id) WHERE city_id IS NOT NULL;
