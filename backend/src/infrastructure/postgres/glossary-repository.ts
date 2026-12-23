import type pg from 'pg';
import type { GlossaryRepository, GlossaryResult, GlossaryTerm } from '../../application/ports.js';
import type { GlossaryConcept } from '../../domain/glossary.js';

// Keeps two glossary imports from interleaving.
const GLOSSARY_LOCK_KEY = 4_217_005;

// All terms travel as one jsonb parameter. Concepts are numbered by their position in the file.
const INPUT = `jsonb_to_recordset($1::jsonb) AS r(concept int, lang text, term text)`;

export class PostgresGlossaryRepository implements GlossaryRepository {
  readonly #pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.#pool = pool;
  }

  async replaceGlossary(concepts: GlossaryConcept[]): Promise<GlossaryResult> {
    const rows = concepts.flatMap((concept, index) =>
      Object.entries(concept).flatMap(([lang, terms]) => terms.map((term) => ({ concept: index + 1, lang, term }))),
    );
    const input = JSON.stringify(rows);

    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [GLOSSARY_LOCK_KEY]);

      const unknown = await client.query<{ lang: string }>(
        `SELECT DISTINCT r.lang FROM ${INPUT}
         WHERE NOT EXISTS (SELECT 1 FROM glossary_languages l WHERE l.code = r.lang) ORDER BY r.lang`,
        [input],
      );
      if (unknown.rows.length) {
        const known = await client.query<{ code: string }>('SELECT code FROM glossary_languages ORDER BY code');
        throw new Error(
          `Unknown glossary language: ${unknown.rows.map((r) => r.lang).join(', ')}. ` +
            `Known: ${known.rows.map((r) => r.code).join(', ')}.`,
        );
      }

      // A term with nothing searchable in it (a stopword) could never match, so it is left out and reported.
      const skipped = await client.query<GlossaryTerm>(
        `SELECT r.lang, r.term FROM ${INPUT} JOIN glossary_languages l ON l.code = r.lang
         WHERE glossary_key(l.config, r.term) IS NULL ORDER BY r.concept, r.lang, r.term`,
        [input],
      );

      await client.query('DELETE FROM glossary_terms');
      const inserted = await client.query(
        `INSERT INTO glossary_terms (concept, lang, term)
         SELECT r.concept, r.lang, r.term FROM ${INPUT} JOIN glossary_languages l ON l.code = r.lang
         WHERE glossary_key(l.config, r.term) IS NOT NULL`,
        [input],
      );

      const incomplete = await client.query<{ concept: number }>(
        `SELECT r.concept FROM (SELECT DISTINCT concept FROM ${INPUT}) r
         WHERE (SELECT count(DISTINCT g.lang) FROM glossary_terms g WHERE g.concept = r.concept) < 2
         ORDER BY r.concept`,
        [input],
      );

      await client.query('COMMIT');
      return {
        concepts: concepts.length - incomplete.rows.length,
        terms: inserted.rowCount ?? 0,
        skipped: skipped.rows,
        incomplete: incomplete.rows.map((r) => r.concept),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
