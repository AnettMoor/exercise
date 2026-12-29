import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../../src/infrastructure/config.js';
import { applyFunctions, migrate, readFunctions, readMigrations, type Migration, type SqlFile } from '../../src/infrastructure/postgres/migrate.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

let db: TestDatabase;
let migrations: Migration[];

before(async () => {
  db = await createTestDatabase();
  migrations = await readMigrations(loadConfig().migrationsDir);
});

after(async () => {
  await db.drop();
});

interface FindingInput {
  entity: string;
  notes?: string | null;
  lang?: 'et' | 'en' | 'unknown';
  sourceLabel?: string | null;
}

let counter = 0;

async function insertFinding({ entity, notes = null, lang = 'unknown', sourceLabel = null }: FindingInput) {
  counter += 1;
  const { rows } = await db.pool.query<{ id: string; entity_norm: string; notes_norm: string | null }>(
    `INSERT INTO findings (source_id, import_key, type, type_raw, entity, entity_raw, source_label,
                           notes, lang, exact_key, dedup_key, raw)
     VALUES ($1, $2, 'username', 'handle', $3, $3, $4, $5, $6, $2, $2, '{}')
     RETURNING id, entity_norm, notes_norm`,
    [`F-${counter}`, `key-${counter}`, entity, sourceLabel, notes, lang],
  );
  return rows[0]!;
}

async function matches(id: string, config: 'fs_et' | 'fs_en', query: string): Promise<boolean> {
  const { rows } = await db.pool.query<{ hit: boolean }>(
    'SELECT tsv @@ plainto_tsquery($2::regconfig, $3) AS hit FROM findings WHERE id = $1',
    [id, config, query],
  );
  return rows[0]!.hit;
}

describe('migrations', () => {
  test('first run applies every migration', async () => {
    const applied = await migrate(db.pool, migrations);
    assert.deepEqual(applied, migrations.map((m) => m.version));
  });

  test('second run is a no-op', async () => {
    assert.deepEqual(await migrate(db.pool, migrations), []);
  });

  test('a migration edited after it was applied is rejected', async () => {
    const edited = migrations.map((m, i) => (i === 0 ? { ...m, checksum: 'edited' } : m));
    await assert.rejects(migrate(db.pool, edited), /was changed after it was applied/);
  });

  test('an applied migration missing on disk is rejected', async () => {
    await assert.rejects(migrate(db.pool, migrations.slice(1)), /missing on disk/);
  });
});

describe('search functions', () => {
  let functions: SqlFile[];
  const likeEscape = async () => (await db.pool.query<{ v: string }>("SELECT like_escape('a_b') AS v")).rows[0]!.v;

  before(async () => {
    functions = await readFunctions(loadConfig().functionsDir);
  });

  test('first run applies every file, second run nothing', async () => {
    assert.deepEqual(await applyFunctions(db.pool, functions), functions.map((f) => f.name));
    assert.deepEqual(await applyFunctions(db.pool, functions), []);
  });

  test('a changed file is applied again and its definition is the one in use', async () => {
    const edited = functions.map((f) => (f.name === '001_like_escape' ? { ...f, sql: f.sql.replace('RETURN replace(', "RETURN 'x' || replace("), checksum: 'edited' } : f));
    assert.deepEqual(await applyFunctions(db.pool, edited), ['001_like_escape']);
    assert.equal(await likeEscape(), 'xa\\_b');
    assert.deepEqual(await applyFunctions(db.pool, functions), ['001_like_escape']);
    assert.equal(await likeEscape(), 'a\\_b');
  });

  test('a failing file names itself and changes nothing', async () => {
    const broken = functions.map((f) => (f.name === '001_like_escape' ? { ...f, sql: `${f.sql}\nSELECT broken(;`, checksum: 'broken' } : f));
    await assert.rejects(applyFunctions(db.pool, broken), /Function file 001_like_escape failed/);
    assert.deepEqual(await applyFunctions(db.pool, functions), []);
  });
});

describe('schema', () => {
  test('sessions run in UTC', async () => {
    const { rows } = await db.pool.query<{ TimeZone: string }>('SHOW timezone');
    assert.equal(rows[0]!.TimeZone, 'UTC');
  });

  test('entity_norm and notes_norm are lowercased and unaccented by Postgres', async () => {
    const row = await insertFinding({ entity: 'Öökull', notes: 'Šifreeritud fail leiti serverist.' });
    assert.equal(row.entity_norm, 'ookull');
    assert.equal(row.notes_norm, 'sifreeritud fail leiti serverist.');
  });

  test('queries normalized with f_unaccent find the generated columns', async () => {
    await insertFinding({ entity: 'Žurnaal_99' });
    const { rows } = await db.pool.query(
      'SELECT 1 FROM findings WHERE entity_norm = lower(f_unaccent($1))',
      ['ŽURNAAL_99'],
    );
    assert.equal(rows.length, 1);
  });

  test('Estonian notes match other inflections and unaccented queries', async () => {
    const { id } = await insertFinding({ entity: 'x1', notes: 'Šifreeritud fail leiti serverist.', lang: 'et' });
    assert.ok(await matches(id, 'fs_et', 'serverile'));
    assert.ok(await matches(id, 'fs_et', 'sifreeritud'));
  });

  test('English notes match other word forms', async () => {
    const { id } = await insertFinding({ entity: 'x2', notes: 'Registered three days before the incident.', lang: 'en' });
    assert.ok(await matches(id, 'fs_en', 'registering incidents'));
  });

  test('notes of unknown language are indexed with both stemmers', async () => {
    const { id } = await insertFinding({ entity: 'x3', notes: 'Kasutaja märgiti õngitsuskampaanias.' });
    assert.ok(await matches(id, 'fs_et', 'ongitsuskampaania'));
    assert.ok(await matches(id, 'fs_en', 'kasutaja'));
  });

  test('a finding can belong to several cases, and links go with the finding', async () => {
    const { id } = await insertFinding({ entity: 'x4' });
    await db.pool.query("INSERT INTO cases (id) VALUES ('C-104'), ('C-122')");
    await db.pool.query("INSERT INTO finding_cases (finding_id, case_id) VALUES ($1, 'C-104'), ($1, 'C-122')", [id]);
    await db.pool.query('DELETE FROM findings WHERE id = $1', [id]);
    const { rows } = await db.pool.query('SELECT 1 FROM finding_cases WHERE finding_id = $1', [id]);
    assert.equal(rows.length, 0);
  });

  test('case ids must be normalized before insert', async () => {
    await assert.rejects(db.pool.query("INSERT INTO cases (id) VALUES (' c-117')"), /cases_id_check/);
  });

});

describe('translate_term', () => {
  async function translate(word: string): Promise<string[]> {
    const { rows } = await db.pool.query<{ term: string }>('SELECT term FROM translate_term($1) ORDER BY term', [word]);
    return rows.map((r) => r.term);
  }

  test('ignores accents and case', async () => {
    for (const word of ['õngitsus', 'ongitsus', 'ÕNGITSUS']) {
      assert.deepEqual(await translate(word), ['phishing'], word);
    }
  });

  // Every inflected form that appears in the dataset's Estonian notes.
  const estonianForms: [string, string[]][] = [
    ['ebakindel', ['uncertain']],
    ['kontrolli', ['verification']],
    ['allikas', ['source']],
    ['domeen', ['domain']],
    // The query language is unknown, so the word is also stemmed as English and matches
    // `register`, which leads back to the Estonian base form. Harmless: same meaning.
    ['registreeriti', ['register', 'registreerima']],
    ['päeva', ['day']],
    ['paeva', ['day']],
    ['rünnakut', ['attack', 'incident']],
    ['kasutaja', ['user']],
    ['õngitsuskampaanias', ['phishing']],
    ['sõnum', ['message']],
    // Search splits `IP-aadressilt` at the hyphen, so this is the word it translates.
    ['aadressilt', ['address']],
    ['šifreeritud', ['encrypted']],
    ['sifreeritud', ['encrypted']],
    ['fail', ['file']],
    ['žurnaal', ['log']],
    ['zurnaal', ['log']],
    ['korduvaid', ['repeated']],
    ['sisselogimisi', ['login']],
    ['öösel', ['night']],
  ];
  for (const [word, expected] of estonianForms) {
    test(`Estonian "${word}"`, async () => {
      assert.deepEqual(await translate(word), expected);
    });
  }

  test('English word forms translate to Estonian', async () => {
    assert.deepEqual(await translate('phished'), ['õngitsus']);
    assert.deepEqual(await translate('Incidents'), ['intsident', 'rünnak']);
    assert.deepEqual(await translate('passwords'), ['parool']);
  });

  test('short stems need an exact match', async () => {
    assert.deepEqual(await translate('oot'), []);
  });

  test('unknown words give no translation', async () => {
    assert.deepEqual(await translate('beaconing'), []);
  });

  test('a word gets at most 5 translations, the equal stem among them', async () => {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`INSERT INTO glossary_terms (concept, lang, term) VALUES
        (101, 'et', 'vahe'), (101, 'en', 'inter'), (102, 'et', 'sisemine'), (102, 'en', 'internal'),
        (103, 'et', 'rahvusvaheline'), (103, 'en', 'international'), (104, 'et', 'suhtlema'), (104, 'en', 'interact'),
        (105, 'et', 'intervjuu'), (105, 'en', 'interview'), (106, 'et', 'tõlgendama'), (106, 'en', 'interpret'),
        (107, 'et', 'katkestama'), (107, 'en', 'interrupt')`);
      const { rows } = await client.query<{ term: string }>('SELECT term FROM translate_term($1)', ['inter']);
      assert.equal(rows.length, 5);
      assert.ok(rows.some((r) => r.term === 'vahe'));
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  test('only translations of 4 or more characters are matched as a prefix', async () => {
    const { rows } = await db.pool.query<{ q: string }>("SELECT search_word_query('žurnaal', false)::text AS q");
    assert.equal(rows[0]?.q, "'zurnaa':* | 'zurnaal':* | 'log'"); // log:* would also find login
    const phishing = await db.pool.query<{ q: string }>("SELECT search_word_query('phishing', false)::text AS q");
    assert.match(phishing.rows[0]?.q ?? '', /'ongitsu':\*/);
  });
});
