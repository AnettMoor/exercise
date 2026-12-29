-- A single word's key was the first of its lexemes in alphabetical order. A plain word has only
-- one, but a hyphenated term has the whole word and each part (`e-mail`: `e-mail`, `e`, `mail`),
-- so `e-mail` got the key `e` and `ip-address` the key `address`, which a query for `address` then
-- translated through. The key is now the lexeme at the first position: the whole word. Several
-- words are unchanged.
CREATE OR REPLACE FUNCTION glossary_key(config regconfig, term text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
BEGIN ATOMIC
  SELECT CASE
    WHEN term ~ '\s' THEN (
      SELECT string_agg(t.lexeme, ' ' ORDER BY p.position, t.lexeme)
        FROM unnest(to_tsvector(config, term)) AS t(lexeme, positions, weights),
             unnest(t.positions) AS p(position)
    )
    ELSE (
      SELECT t.lexeme
        FROM unnest(to_tsvector(config, term)) AS t(lexeme, positions, weights)
       ORDER BY t.positions[1], t.lexeme
       LIMIT 1
    )
  END;
END;

-- The stored keys were set by the old definition. The trigger sets them again.
UPDATE glossary_terms SET term = term;
