-- Escapes LIKE wildcards so user input like `salt_drift73` or `100%` matches literally.
CREATE OR REPLACE FUNCTION like_escape(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN replace(replace(replace($1, '\', '\\'), '%', '\%'), '_', '\_');
