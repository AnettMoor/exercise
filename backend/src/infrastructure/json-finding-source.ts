import path from 'node:path';
import type { FindingSource, SourceData } from '../application/ports.js';
import { readJsonFile } from './read-json-file.js';

// Reads `{ "_meta": { "count": n }, "findings": [...] }`, or a bare array of findings.
export class JsonFindingSource implements FindingSource {
  readonly #file: string;

  constructor(file: string) {
    this.#file = path.resolve(file);
  }

  async read(): Promise<SourceData> {
    const data = await readJsonFile(this.#file, `Data file not found: ${this.#file}. Set DATA_PATH to the findings JSON file.`);
    if (Array.isArray(data)) return { location: this.#file, declaredCount: null, records: data };

    const { findings, _meta: meta } = (data ?? {}) as { findings?: unknown; _meta?: { count?: unknown } };
    if (!Array.isArray(findings)) {
      throw new Error(`${this.#file} has no "findings" array`);
    }
    const declaredCount = typeof meta?.count === 'number' ? meta.count : null;
    return { location: this.#file, declaredCount, records: findings };
  }
}
