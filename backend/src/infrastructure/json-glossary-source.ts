import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { GlossaryData, GlossarySource } from '../application/ports.js';
import { parseGlossary } from '../domain/glossary.js';

// Reads `{ "concepts": [{ "et": [...], "en": [...] }, ...] }`.
export class JsonGlossarySource implements GlossarySource {
  readonly #file: string;

  constructor(file: string) {
    this.#file = path.resolve(file);
  }

  async read(): Promise<GlossaryData> {
    let text: string;
    try {
      text = await readFile(this.#file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`Glossary file not found: ${this.#file}. Set GLOSSARY_PATH to the glossary JSON file.`, {
          cause: error,
        });
      }
      throw error;
    }
    return { location: this.#file, concepts: parseGlossary(JSON.parse(text)) };
  }
}
