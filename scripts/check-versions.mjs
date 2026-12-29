// Fails if the Node version differs between .nvmrc, package.json engines,
// the Containerfile base image and the running Node.
import { existsSync, readFileSync } from 'node:fs';

const expected = readFileSync('.nvmrc', 'utf8').trim();
const problems = [];

const engines = JSON.parse(readFileSync('package.json', 'utf8')).engines?.node ?? '';
if (!engines.startsWith(`>=${expected} `)) {
  problems.push(`package.json engines "${engines}" does not start at ${expected}`);
}

if (existsSync('Containerfile')) {
  // `node:26.8.1-trixie-slim`, with or without a registry path such as `docker.io/library/`.
  const images = [...readFileSync('Containerfile', 'utf8').matchAll(/^FROM\s+(?:\S+\/)?node:([\w.]+?)(?:-\S+)?(?:\s|$)/gm)];
  if (images.length === 0) problems.push('Containerfile has no node base image');
  for (const [, version] of images) {
    if (version !== expected) problems.push(`Containerfile uses node:${version}, .nvmrc says ${expected}`);
  }
}

if (process.version !== `v${expected}`) {
  problems.push(`running Node ${process.version}, .nvmrc says ${expected}`);
}

if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log(`Node ${expected} everywhere`);
