-- One query word: matched in Estonian and English, as a prefix (the Estonian stemmer leaves
-- `server` but stems `serverist` to `serveri`), plus its translations. Words shorter than 3
-- characters are matched whole, except the word still being typed (`last`), which is always a
-- prefix so results narrow letter by letter. A translation is a prefix only with at least 4
-- characters (`log:*` would also match `login`), and one of several words is searched as a phrase.
-- `word` must contain only letters and digits; the application guarantees that.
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
