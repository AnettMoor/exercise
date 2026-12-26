-- The concepts with a term matching `term`, and how far apart the stem lengths are. A whole
-- match compares the full key, as for a quoted phrase. Otherwise, for single words only: equal
-- stems, or one starts with the other and the shorter has at least 4 characters. Equal keys and
-- shorter stored keys are found through btree, longer stored keys through an SP-GiST prefix search.
-- The key is looked up from a variable, one language at a time: in a join the planner computes it
-- again for every glossary row instead of using the indexes.
CREATE OR REPLACE FUNCTION glossary_matches(term text, whole boolean)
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
