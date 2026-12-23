import type { GlossaryRepository, GlossaryResult, GlossarySource } from './ports.js';

export interface GlossaryImportReport extends GlossaryResult {
  location: string;
}

export interface GlossaryImportDeps {
  source: GlossarySource;
  repository: GlossaryRepository;
}

// The file is the source of truth: the stored glossary becomes exactly what it contains.
export async function importGlossary({ source, repository }: GlossaryImportDeps): Promise<GlossaryImportReport> {
  const data = await source.read();
  const result = await repository.replaceGlossary(data.concepts);
  return { location: data.location, ...result };
}
