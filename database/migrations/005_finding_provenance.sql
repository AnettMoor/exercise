-- Which import first brought each finding in. Re-imports of the same record don't change it.
-- Nullable because rows loaded before this migration have no reliable answer.
ALTER TABLE findings ADD COLUMN first_ingest_run_id bigint REFERENCES ingest_runs (id);

CREATE INDEX findings_first_ingest_run_id_idx ON findings (first_ingest_run_id);
