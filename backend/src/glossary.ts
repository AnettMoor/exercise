// Entry point: replaces the stored translation glossary with the file at GLOSSARY_PATH.
// Safe to re-run: the result only depends on the file. `npm run migrate` does this too.
import { loadGlossary } from './infrastructure/load-glossary.js';
import { runScript } from './infrastructure/run-script.js';

await runScript('glossary import failed', async ({ config, logger, pool }) => {
  await loadGlossary(pool, config.glossaryPath, logger);
});
