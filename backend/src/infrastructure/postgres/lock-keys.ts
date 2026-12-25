// Advisory lock keys, one per kind of writer, so two runs of the same kind (e.g. two containers)
// never interleave. Arbitrary numbers; keep them together so a new one can't reuse a key.
export const LOCK_KEYS = {
  migrate: 4_217_003,
  import: 4_217_004,
  glossary: 4_217_005,
} as const;
