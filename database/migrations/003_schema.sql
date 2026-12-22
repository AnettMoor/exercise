CREATE TYPE finding_type AS ENUM ('domain', 'ip', 'email', 'username', 'pseudonym', 'wallet', 'unknown');

-- The data has no case metadata, only ids (C-101 to C-140).
CREATE TABLE cases (
  id text PRIMARY KEY CHECK (id ~ '^C-[0-9]+$')
);

-- Search document: entity ranks above notes, notes above the source host.
CREATE FUNCTION finding_document(cfg regconfig, entity text, notes text, source_label text)
  RETURNS tsvector
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  RETURN setweight(to_tsvector(cfg, coalesce(entity, '')), 'A')
      || setweight(to_tsvector(cfg, coalesce(notes, '')), 'B')
      || setweight(to_tsvector(cfg, coalesce(source_label, '')), 'C');

CREATE TABLE findings (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  source_id     text NOT NULL,                -- id from the file, not unique (F-10578, F-10401)
  import_key    text NOT NULL UNIQUE,         -- sha256 of the raw record with sorted keys
  type          finding_type NOT NULL,
  type_raw      text NOT NULL,
  entity        text NOT NULL,                -- trimmed display form
  entity_raw    text NOT NULL,
  entity_norm   text NOT NULL GENERATED ALWAYS AS (lower(f_unaccent(entity))) STORED,
  source_label  text,                         -- URL host, e.g. chat.example
  source_url    text,                         -- only valid http(s) URLs, otherwise NULL
  source_raw    text,
  observed_at   timestamptz,                  -- UTC, NULL if the raw value could not be parsed
  observed_raw  text,
  notes         text,                         -- plain text, never HTML
  notes_norm    text GENERATED ALWAYS AS (lower(f_unaccent(notes))) STORED,
  lang          text NOT NULL CHECK (lang IN ('et', 'en', 'unknown')),
  exact_key     text NOT NULL,                -- sha256 of the raw record without its id
  dedup_key     text NOT NULL,                -- type | entity | canonical URL | UTC time
  duplicate_of  uuid REFERENCES findings (id) ON DELETE SET NULL,
  issues        text[] NOT NULL DEFAULT '{}',
  raw           jsonb NOT NULL,               -- original record, untouched
  ingested_at   timestamptz NOT NULL DEFAULT now(),
  -- Notes of unknown language are indexed with both stemmers.
  tsv           tsvector NOT NULL GENERATED ALWAYS AS (
                  CASE lang
                    WHEN 'et' THEN finding_document('fs_et', entity, notes, source_label)
                    WHEN 'en' THEN finding_document('fs_en', entity, notes, source_label)
                    ELSE finding_document('fs_et', entity, notes, source_label)
                      || finding_document('fs_en', entity, notes, source_label)
                  END
                ) STORED,
  CHECK (duplicate_of <> id)
);

CREATE INDEX findings_source_id_idx ON findings (source_id);
CREATE INDEX findings_type_idx ON findings (type);
CREATE INDEX findings_observed_at_idx ON findings (observed_at);
CREATE INDEX findings_entity_norm_idx ON findings (entity_norm);
CREATE INDEX findings_exact_key_idx ON findings (exact_key);
CREATE INDEX findings_dedup_key_idx ON findings (dedup_key);
CREATE INDEX findings_duplicate_of_idx ON findings (duplicate_of);
CREATE INDEX findings_tsv_idx ON findings USING gin (tsv);
CREATE INDEX findings_entity_trgm_idx ON findings USING gin (entity_norm gin_trgm_ops);
CREATE INDEX findings_notes_trgm_idx ON findings USING gin (notes_norm gin_trgm_ops);

-- One finding can belong to several cases (F-10906: C-104 and C-122).
CREATE TABLE finding_cases (
  finding_id uuid NOT NULL REFERENCES findings (id) ON DELETE CASCADE,
  case_id    text NOT NULL REFERENCES cases (id),
  PRIMARY KEY (finding_id, case_id)
);

CREATE INDEX finding_cases_case_id_idx ON finding_cases (case_id);

CREATE TABLE ingest_runs (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  file         text NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  total        integer,
  inserted     integer,
  updated      integer,
  issues       jsonb                          -- count per issue flag
);
