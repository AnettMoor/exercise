-- Search query building lives in the database so that query words go through exactly
-- the same configs (unaccent + stemmers) and translation lookup as the stored data.

-- Escapes LIKE wildcards so user input like `salt_drift73` or `100%` matches literally.
CREATE FUNCTION like_escape(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN replace(replace(replace($1, '\', '\\'), '%', '\%'), '_', '\_');

-- One query word: matched in Estonian and English, as a prefix (the Estonian stemmer
-- leaves `server` but stems `serverist` to `serveri`), plus its translations.
-- Words shorter than 3 characters are matched whole, except the word still being typed
-- (`last`), which is always a prefix so results narrow letter by letter.
-- `word` must contain only letters and digits; the application guarantees that.
CREATE FUNCTION search_word_query(word text, last boolean) RETURNS tsquery
  LANGUAGE plpgsql STABLE PARALLEL SAFE STRICT
AS $$
DECLARE
  suffix text := CASE WHEN last OR length(word) >= 3 THEN ':*' ELSE '' END;
  result tsquery;
  translation record;
BEGIN
  result := to_tsquery('fs_et', quote_literal(word) || suffix) || to_tsquery('fs_en', quote_literal(word) || suffix);
  FOR translation IN SELECT term, config FROM translate_term(word) LOOP
    result := result || to_tsquery(translation.config, quote_literal(translation.term) || ':*');
  END LOOP;
  RETURN result;
END;
$$;

-- All words must match (AND); each word may match in either language or through a translation (OR).
-- Quoted phrases must match as phrases in either language. No words and no phrases gives NULL,
-- which matches nothing.
CREATE FUNCTION search_tsquery(words text[], phrases text[]) RETURNS tsquery
  LANGUAGE plpgsql STABLE PARALLEL SAFE
AS $$
DECLARE
  result tsquery;
  part_query tsquery;
  part text;
  n int := 0;
BEGIN
  FOREACH part IN ARRAY coalesce(words, '{}') LOOP
    n := n + 1;
    part_query := search_word_query(part, n = cardinality(words));
    result := CASE WHEN result IS NULL THEN part_query ELSE result && part_query END;
  END LOOP;
  FOREACH part IN ARRAY coalesce(phrases, '{}') LOOP
    part_query := phraseto_tsquery('fs_et', part) || phraseto_tsquery('fs_en', part);
    result := CASE WHEN result IS NULL THEN part_query ELSE result && part_query END;
  END LOOP;
  RETURN result;
END;
$$;
