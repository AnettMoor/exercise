import path from 'node:path';
import type { GlossaryData, GlossarySource } from '../application/ports.js';
import { parseGlossary } from '../domain/glossary.js';
import { readJsonFile } from './read-json-file.js';

// Reads `{ "concepts": [{ "et": [...], "en": [...] }, ...] }`.
export class JsonGlossarySource implements GlossarySource {
  readonly #file: string;

  constructor(file: string) {
    this.#file = path.resolve(file);
  }

  async read(): Promise<GlossaryData> {
    const data = await readJsonFile(this.#file, `Glossary file not found: ${this.#file}. Set GLOSSARY_PATH to the glossary JSON file.`);
    return { location: this.#file, concepts: parseGlossary(data) };
  }
}
