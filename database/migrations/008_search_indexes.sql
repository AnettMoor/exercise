-- Search reads each kind of match through an index. This is the one that was missing:
-- the start of a source id, in any case (`f-1040` lists F-10400 to F-10409).
-- text_pattern_ops lets LIKE 'prefix%' use the index whatever the database collation is.
CREATE INDEX findings_source_id_lower_idx ON findings (lower(source_id) text_pattern_ops);
