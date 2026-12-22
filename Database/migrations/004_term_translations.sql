-- Hand-maintained Estonian <-> English domain terms, used to expand search queries
-- across languages. Terms are base forms; queries match them through the stemmers.
-- Covers the vocabulary of the dataset. Extend by adding a new migration.
CREATE TABLE term_translations (
  term_et text NOT NULL,
  term_en text NOT NULL,
  PRIMARY KEY (term_et, term_en)
);

CREATE INDEX term_translations_term_en_idx ON term_translations (term_en);

INSERT INTO term_translations (term_et, term_en) VALUES
  ('allikas', 'source'),
  ('ebakindel', 'uncertain'),
  ('kontroll', 'verification'),
  ('domeen', 'domain'),
  ('registreerima', 'register'),
  ('päev', 'day'),
  ('rünnak', 'attack'),
  ('rünnak', 'incident'),
  ('intsident', 'incident'),
  ('kasutaja', 'user'),
  ('õngitsus', 'phishing'),
  ('kampaania', 'campaign'),
  ('sõnum', 'message'),
  ('aadress', 'address'),
  ('šifreeritud', 'encrypted'),
  ('fail', 'file'),
  ('žurnaal', 'log'),
  ('logi', 'log'),
  ('sisselogimine', 'login'),
  ('korduv', 'repeated'),
  ('öö', 'night'),
  ('parool', 'password'),
  ('räsi', 'hash'),
  ('lekkinud', 'leaked'),
  ('vestlus', 'chat');
