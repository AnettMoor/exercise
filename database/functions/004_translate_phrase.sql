-- Translations of a quoted phrase: only terms that are exactly the phrase, since quotes ask for
-- those words in that order.
CREATE OR REPLACE FUNCTION translate_phrase(phrase text)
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
