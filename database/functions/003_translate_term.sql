-- Translations of one query word, with the config to search them in: the other-language terms
-- of every concept with a matching term. At most 5, closest stem length first. A short stem can
-- be the start of hundreds of terms (inter-, trans-), and every translation is one more prefix
-- search over the findings.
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
