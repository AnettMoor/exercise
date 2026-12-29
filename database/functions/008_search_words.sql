-- The query words full-text search can require. A word a config drops as a stopword (`the`, `on`)
-- is missing from every note indexed in that language, so requiring it leaves those notes out:
-- `file on the server` found nothing where `file server` found the file. Such a word is left out
-- of the query instead, as websearch_to_tsquery does. Only the English config has stopwords.
CREATE OR REPLACE FUNCTION search_words(words text[]) RETURNS text[]
  LANGUAGE sql STABLE PARALLEL SAFE STRICT
BEGIN ATOMIC
  SELECT coalesce(array_agg(u.word ORDER BY u.n), '{}')
    FROM unnest(words) WITH ORDINALITY AS u(word, n)
   WHERE to_tsvector('fs_et', u.word) <> ''::tsvector
     AND to_tsvector('fs_en', u.word) <> ''::tsvector;
END;
