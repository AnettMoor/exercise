-- All words must match (AND); each word may match in either language or through a translation (OR).
-- Quoted phrases must match as phrases in either language, or through a translation of the whole
-- phrase. No words and no phrases gives NULL, which matches nothing.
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
