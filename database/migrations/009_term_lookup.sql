-- Translation lookup through indexes, with a limit per word.
--
-- The matching rule stays the one from 004: two stems match when they are equal, or when one
-- starts with the other and the shorter one has at least 4 characters. Checking every term
-- with stems_match() reads the whole table for each query word, which is fine for a few dozen
-- terms but takes over 150 ms per word with 100k. Here each case is its own indexed lookup:
-- equal stems and shorter stored stems (prefixes of the query stem) through btree, longer
-- stored stems through an SP-GiST prefix search (^@).
CREATE INDEX term_translations_stem_et_idx ON term_translations (stem_et);
CREATE INDEX term_translations_stem_en_idx ON term_translations (stem_en);
CREATE INDEX term_translations_stem_et_prefix_idx ON term_translations USING spgist (stem_et);
CREATE INDEX term_translations_stem_en_prefix_idx ON term_translations USING spgist (stem_en);

-- At most 5 translations per word, closest stem length first. A short stem can be the start
-- of hundreds of terms (inter-, trans-), and every translation is one more prefix search over
-- the findings: one word with 939 translations took 12 s on a million findings.
CREATE OR REPLACE FUNCTION translate_term(word text)
  RETURNS TABLE (term text, config regconfig)
  LANGUAGE plpgsql STABLE PARALLEL SAFE STRICT
AS $$
DECLARE
  query_et text := (tsvector_to_array(to_tsvector('fs_et'::regconfig, word)))[1];
  query_en text := (tsvector_to_array(to_tsvector('fs_en'::regconfig, word)))[1];
BEGIN
  RETURN QUERY
  WITH matches (found_term, found_config, distance) AS (
    SELECT t.term_en, 'fs_en'::regconfig, abs(length(t.stem_et) - length(query_et))
      FROM term_translations t
     WHERE t.stem_et = query_et
        OR t.stem_et = ANY (ARRAY(SELECT left(query_et, n) FROM generate_series(4, length(query_et) - 1) n))
    UNION ALL
    SELECT t.term_en, 'fs_en'::regconfig, length(t.stem_et) - length(query_et)
      FROM term_translations t
     WHERE length(query_et) >= 4 AND t.stem_et ^@ query_et
    UNION ALL
    SELECT t.term_et, 'fs_et'::regconfig, abs(length(t.stem_en) - length(query_en))
      FROM term_translations t
     WHERE t.stem_en = query_en
        OR t.stem_en = ANY (ARRAY(SELECT left(query_en, n) FROM generate_series(4, length(query_en) - 1) n))
    UNION ALL
    SELECT t.term_et, 'fs_et'::regconfig, length(t.stem_en) - length(query_en)
      FROM term_translations t
     WHERE length(query_en) >= 4 AND t.stem_en ^@ query_en
  )
  SELECT found_term, found_config
    FROM matches
   GROUP BY found_term, found_config
   ORDER BY min(distance), found_term
   LIMIT 5;
END;
$$;

DROP FUNCTION stems_match(text, text);

-- Same as in 006, except that a translation is only matched as a prefix when it has at least
-- 4 characters. The prefix finds Estonian inflections and compounds (`rünnak` in `rünnakut`,
-- `õngitsus` in `õngitsuskampaanias`), but a short one finds unrelated words: `log:*` also
-- matches `login`.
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
    result := result || to_tsquery(
      translation.config,
      quote_literal(translation.term) || CASE WHEN length(translation.term) >= 4 THEN ':*' ELSE '' END
    );
  END LOOP;
  RETURN result;
END;
$$;
