-- Pieces of text to look for inside notes for one query word: the word itself and its
-- translations, lowercased and without accents like notes_norm. This is what finds a word
-- inside an Estonian compound, which the stemmer keeps as one word: `kampaania` and
-- `campaign` in `õngitsuskampaanias`. Pieces shorter than 4 characters are left out,
-- because they appear inside too many unrelated words.
CREATE OR REPLACE FUNCTION search_word_terms(word text) RETURNS text[]
  LANGUAGE sql STABLE PARALLEL SAFE STRICT
BEGIN ATOMIC
  SELECT coalesce(array_agg(DISTINCT t.term), '{}')
    FROM (
      SELECT lower(f_unaccent(word)) AS term
      UNION
      SELECT lower(f_unaccent(tt.term)) FROM translate_term(word) tt
    ) t
   WHERE length(t.term) >= 4;
END;
