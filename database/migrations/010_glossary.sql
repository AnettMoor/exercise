-- The translation table becomes a glossary: one row per term, grouped into concepts. Terms of
-- the same concept in different languages translate to each other. A new language is new rows
-- rather than new columns, and one term can name several concepts (`rünnak` is both an attack
-- and an incident).
--
-- The glossary is loaded from database/glossary.json by `npm run glossary`, which replaces the
-- whole table, so terms change without a migration. This migration only moves the existing
-- pairs over, one concept per pair.

-- Each glossary language with the text search config its terms are compared through. Adding a
-- language here makes its terms usable for translation; searching notes written in it also
-- needs the findings index to know the language.
CREATE TABLE glossary_languages (
  code   text PRIMARY KEY CHECK (code ~ '^[a-z]{2}$'),
  config regconfig NOT NULL
);

INSERT INTO glossary_languages (code, config) VALUES ('et', 'fs_et'), ('en', 'fs_en');

-- How a term is compared: through the same config as the notes, so accents, case and word forms
-- don't matter. A single word is its stem. Several words are their stems in order, which is
-- also how a quoted phrase in a query is compared. NULL when nothing searchable is left, as
-- for a stopword.
CREATE FUNCTION glossary_key(config regconfig, term text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
BEGIN ATOMIC
  SELECT CASE
    WHEN term ~ '\s' THEN (
      SELECT string_agg(t.lexeme, ' ' ORDER BY p.position, t.lexeme)
        FROM unnest(to_tsvector(config, term)) AS t(lexeme, positions, weights),
             unnest(t.positions) AS p(position)
    )
    ELSE (tsvector_to_array(to_tsvector(config, term)))[1]
  END;
END;

CREATE TABLE glossary_terms (
  concept   integer NOT NULL,
  lang      text NOT NULL REFERENCES glossary_languages (code),
  term      text NOT NULL CHECK (term ~ '^[[:alnum:]]+([ -][[:alnum:]]+)*$'),
  term_key  text NOT NULL,          -- set by the trigger below
  multiword boolean NOT NULL,       -- set by the trigger below
  PRIMARY KEY (concept, lang, term)
);

CREATE FUNCTION glossary_terms_set_key() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  NEW.term_key := glossary_key((SELECT config FROM glossary_languages WHERE code = NEW.lang), NEW.term);
  IF NEW.term_key IS NULL THEN
    RAISE EXCEPTION 'glossary term "%" (%) has no searchable words, e.g. it is a stopword', NEW.term, NEW.lang
      USING ERRCODE = 'check_violation';
  END IF;
  NEW.multiword := NEW.term ~ '\s';
  RETURN NEW;
END;
$$;

CREATE TRIGGER glossary_terms_set_key BEFORE INSERT OR UPDATE ON glossary_terms
  FOR EACH ROW EXECUTE FUNCTION glossary_terms_set_key();

-- Same lookups as in 009: equal keys and shorter stored keys through btree, longer stored keys
-- through an SP-GiST prefix search. Only single words are looked up by prefix.
CREATE INDEX glossary_terms_key_idx ON glossary_terms (term_key);
CREATE INDEX glossary_terms_key_prefix_idx ON glossary_terms USING spgist (term_key) WHERE NOT multiword;
CREATE INDEX glossary_terms_concept_idx ON glossary_terms (concept);

INSERT INTO glossary_terms (concept, lang, term)
SELECT p.n, v.lang, v.term
  FROM (SELECT row_number() OVER (ORDER BY term_et, term_en)::int AS n, term_et, term_en FROM term_translations) p,
       LATERAL (VALUES ('et', p.term_et), ('en', p.term_en)) AS v(lang, term);

-- The concepts with a term matching `term`, and how far apart the stem lengths are. A whole
-- match compares the full key, as for a quoted phrase. Otherwise the rule is unchanged from 004
-- and 009, for single words only: equal stems, or one starts with the other and the shorter has
-- at least 4 characters. The key is looked up from a variable, one language at a time: in a
-- join the planner computes it again for every glossary row instead of using the indexes.
CREATE FUNCTION glossary_matches(term text, whole boolean)
  RETURNS TABLE (concept integer, lang text, distance integer)
  LANGUAGE plpgsql STABLE PARALLEL SAFE STRICT
AS $$
DECLARE
  language record;
  key text;
BEGIN
  FOR language IN SELECT l.code, l.config FROM glossary_languages l LOOP
    key := glossary_key(language.config, term);
    CONTINUE WHEN key IS NULL;
    IF whole THEN
      RETURN QUERY
        SELECT g.concept, g.lang, 0 FROM glossary_terms g WHERE g.term_key = key AND g.lang = language.code;
    ELSE
      RETURN QUERY
        SELECT g.concept, g.lang, abs(length(g.term_key) - length(key))
          FROM glossary_terms g
         WHERE g.lang = language.code AND NOT g.multiword
           AND (g.term_key = key
                OR g.term_key = ANY (ARRAY(SELECT left(key, n) FROM generate_series(4, length(key) - 1) n)))
        UNION ALL
        SELECT g.concept, g.lang, length(g.term_key) - length(key)
          FROM glossary_terms g
         WHERE g.lang = language.code AND NOT g.multiword AND length(key) >= 4 AND g.term_key ^@ key;
    END IF;
  END LOOP;
END;
$$;

-- Translations of one query word, with the config to search them in: the other-language terms
-- of every concept with a matching term. At most 5, closest stem length first.
CREATE OR REPLACE FUNCTION translate_term(word text)
  RETURNS TABLE (term text, config regconfig)
  LANGUAGE plpgsql STABLE PARALLEL SAFE STRICT
AS $$
BEGIN
  RETURN QUERY
  SELECT o.term, l.config
    FROM glossary_matches(word, false) m
    JOIN glossary_terms o ON o.concept = m.concept AND o.lang <> m.lang
    JOIN glossary_languages l ON l.code = o.lang
   GROUP BY o.term, l.config
   ORDER BY min(m.distance), o.term
   LIMIT 5;
END;
$$;

-- Translations of a quoted phrase: only terms that are exactly the phrase, since quotes ask for
-- those words in that order.
CREATE FUNCTION translate_phrase(phrase text)
  RETURNS TABLE (term text, config regconfig)
  LANGUAGE sql STABLE PARALLEL SAFE STRICT
BEGIN ATOMIC
  SELECT DISTINCT o.term, l.config
    FROM glossary_matches(phrase, true) m
    JOIN glossary_terms o ON o.concept = m.concept AND o.lang <> m.lang
    JOIN glossary_languages l ON l.code = o.lang
   ORDER BY o.term
   LIMIT 5;
END;

-- A translation of several words is searched as a phrase. Otherwise as in 009.
CREATE OR REPLACE FUNCTION search_word_query(word text, last boolean) RETURNS tsquery
  LANGUAGE plpgsql STABLE PARALLEL SAFE STRICT
AS $$
DECLARE
  suffix text := CASE WHEN last OR length(word) >= 3 THEN ':*' ELSE '' END;
  result tsquery;
  translation record;
BEGIN
  result := to_tsquery('fs_et', quote_literal(word) || suffix) || to_tsquery('fs_en', quote_literal(word) || suffix);
  FOR translation IN SELECT term, config FROM translate_term(word) LOOP
    result := result || CASE
      WHEN translation.term ~ '\s' THEN phraseto_tsquery(translation.config, translation.term)
      WHEN length(translation.term) >= 4 THEN to_tsquery(translation.config, quote_literal(translation.term) || ':*')
      ELSE to_tsquery(translation.config, quote_literal(translation.term))
    END;
  END LOOP;
  RETURN result;
END;
$$;

-- Quoted phrases now also match through their translations. Otherwise as in 006.
CREATE OR REPLACE FUNCTION search_tsquery(words text[], phrases text[]) RETURNS tsquery
  LANGUAGE plpgsql STABLE PARALLEL SAFE
AS $$
DECLARE
  result tsquery;
  part_query tsquery;
  part text;
  translation record;
  n int := 0;
BEGIN
  FOREACH part IN ARRAY coalesce(words, '{}') LOOP
    n := n + 1;
    part_query := search_word_query(part, n = cardinality(words));
    result := CASE WHEN result IS NULL THEN part_query ELSE result && part_query END;
  END LOOP;
  FOREACH part IN ARRAY coalesce(phrases, '{}') LOOP
    part_query := phraseto_tsquery('fs_et', part) || phraseto_tsquery('fs_en', part);
    FOR translation IN SELECT term, config FROM translate_phrase(part) LOOP
      part_query := part_query || phraseto_tsquery(translation.config, translation.term);
    END LOOP;
    result := CASE WHEN result IS NULL THEN part_query ELSE result && part_query END;
  END LOOP;
  RETURN result;
END;
$$;

DROP TABLE term_translations;
