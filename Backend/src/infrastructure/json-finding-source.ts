import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { FindingSource, SourceData } from '../application/ports.js';

// Reads `{ "_meta": { "count": n }, "findings": [...] }`, or a bare array of findings.
export class JsonFindingSource implements FindingSource {
  readonly #file: string;

  constructor(file: string) {
    this.#file = path.resolve(file);
  }

  async read(): Promise<SourceData> {
    let text: string;
    try {
      text = await readFile(this.#file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`Data file not found: ${this.#file}. Set DATA_PATH to the findings JSON file.`, {
          cause: error,
        });
      }
      throw error;
    }

    const data: unknown = JSON.parse(text);
    if (Array.isArray(data)) return { location: this.#file, declaredCount: null, records: data };

    const { findings, _meta: meta } = (data ?? {}) as { findings?: unknown; _meta?: { count?: unknown } };
    if (!Array.isArray(findings)) {
      throw new Error(`${this.#file} has no "findings" array`);
    }
    const declaredCount = typeof meta?.count === 'number' ? meta.count : null;
    return { location: this.#file, declaredCount, records: findings };
  }
}
