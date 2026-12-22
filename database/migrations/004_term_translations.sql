-- Hand-maintained Estonian <-> English domain terms, used to expand search queries
-- across languages. Covers the vocabulary of the dataset. Extend by adding a new migration.
--
-- Terms are stored as written. Lookups never compare raw text: both the stored term and
-- the query word go through the same text search config (unaccent + stemmer), so
-- `ongitsus`, `õngitsus` and `ÕNGITSUS` all find the same row.
CREATE TABLE term_translations (
  term_et text NOT NULL CHECK (term_et !~ '\s'),
  term_en text NOT NULL CHECK (term_en !~ '\s'),
  stem_et text NOT NULL GENERATED ALWAYS AS ((tsvector_to_array(to_tsvector('fs_et'::regconfig, term_et)))[1]) STORED,
  stem_en text NOT NULL GENERATED ALWAYS AS ((tsvector_to_array(to_tsvector('fs_en'::regconfig, term_en)))[1]) STORED,
  PRIMARY KEY (term_et, term_en)
);

-- The Estonian stemmer often leaves the base form and its inflections with different
-- stems (rünnak -> runnak, rünnakut -> runnaku; domeen -> domee, domeeni -> domeeni).
-- So two stems match when they are equal, or when one starts with the other and the
-- shorter one has at least 4 characters. The minimum keeps very short stems from
-- matching unrelated words; short terms need their inflected forms listed explicitly.
CREATE FUNCTION stems_match(a text, b text) RETURNS boolean
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN a = b
      OR (least(length(a), length(b)) >= 4 AND (starts_with(a, b) OR starts_with(b, a)));

-- Translations of one query word, with the config to search them in.
CREATE FUNCTION translate_term(word text)
  RETURNS TABLE (term text, config regconfig)
  LANGUAGE sql STABLE PARALLEL SAFE STRICT
BEGIN ATOMIC
  SELECT t.term_en, 'fs_en'::regconfig
    FROM term_translations t
   WHERE stems_match((tsvector_to_array(to_tsvector('fs_et'::regconfig, word)))[1], t.stem_et)
  UNION
  SELECT t.term_et, 'fs_et'::regconfig
    FROM term_translations t
   WHERE stems_match((tsvector_to_array(to_tsvector('fs_en'::regconfig, word)))[1], t.stem_en);
END;

INSERT INTO term_translations (term_et, term_en) VALUES
  ('allikas', 'source'),
  ('ebakindel', 'uncertain'),
  ('kontroll', 'verification'),
  ('domeen', 'domain'),
  ('registreerima', 'register'),
  ('päev', 'day'),
  ('rünnak', 'attack'),
  ('rünnak', 'incident'),
  ('intsident', 'incident'),
  ('kasutaja', 'user'),
  ('õngitsus', 'phishing'),
  ('kampaania', 'campaign'),
  ('sõnum', 'message'),
  ('aadress', 'address'),
  ('šifreeritud', 'encrypted'),
  ('fail', 'file'),
  ('žurnaal', 'log'),
  ('logi', 'log'),
  ('sisselogimine', 'login'),
  ('korduv', 'repeated'),
  ('öö', 'night'),
  ('öösel', 'night'),
  ('parool', 'password'),
  ('räsi', 'hash'),
  ('lekkinud', 'leaked'),
  ('vestlus', 'chat');
