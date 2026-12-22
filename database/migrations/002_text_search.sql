-- unaccent() is only STABLE because it finds its dictionary through search_path.
-- With the schema and dictionary named explicitly the result can't change, so it is
-- safe to mark IMMUTABLE, which generated columns and indexes require.
-- Every query that matches against the _norm columns must go through this function too.
CREATE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN public.unaccent('public.unaccent'::regdictionary, $1);

-- Accents are stripped before stemming, so `ookull` matches `Öökull` and
-- `sifreeritud` matches `Šifreeritud`. Documents and queries use the same config,
-- so the stems stay consistent even where the stemmer would treat õ/ä/ö/ü differently.
CREATE TEXT SEARCH CONFIGURATION fs_et (COPY = pg_catalog.estonian);
ALTER TEXT SEARCH CONFIGURATION fs_et
  ALTER MAPPING FOR word, hword, hword_part WITH unaccent, estonian_stem;

CREATE TEXT SEARCH CONFIGURATION fs_en (COPY = pg_catalog.english);
ALTER TEXT SEARCH CONFIGURATION fs_en
  ALTER MAPPING FOR word, hword, hword_part WITH unaccent, english_stem;
