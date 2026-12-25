import { readFile } from 'node:fs/promises';

// Reads and parses a JSON file. A missing file throws `notFound`, which should say which
// setting points at it.
export async function readJsonFile(file: string, notFound: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(notFound, { cause: error });
    throw error;
  }
  return JSON.parse(text);
}
