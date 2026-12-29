import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const API_FILE = 'apps/soccer-stats/video-api/.env.local';
const WORKER_FILE = 'apps/soccer-stats/video-worker/.env.local';
const GENERATED = ['VIDEO_WORKER_TOKEN', 'MEDIA_SECRET'];

/**
 * Gives the API and the worker the same secrets, keeping any that are there.
 * Returns what to tell the developer, which never includes a value.
 */
export async function writeLocalSecrets(
  workspace: string,
  env: NodeJS.ProcessEnv,
): Promise<string[]> {
  const files = await Promise.all(
    [API_FILE, WORKER_FILE].map(async (name) => {
      const path = join(workspace, name);
      const text = await readIfThere(path);
      return { name, path, text, values: parseEnv(text) };
    }),
  );
  const report: string[] = [];

  for (const name of GENERATED) {
    const present = files.map((file) => file.values[name]).filter(Boolean);
    if (new Set(present).size > 1) {
      report.push(
        `${name} differs between ${API_FILE} and ${WORKER_FILE}. ` +
          'Remove it from one of them and run this again.',
      );
    }
    const value = present[0] ?? randomBytes(32).toString('base64url');

    for (const file of files.filter((file) => !file.values[name])) {
      file.text = withVariable(file.text, name, value);
      // Only the owner may read a new file
      await writeFile(file.path, file.text, { mode: 0o600 });
      report.push(`Added ${name} to ${file.name}.`);
    }
  }

  if (!env['CLERK_SECRET_KEY'] && !files[0].values['CLERK_SECRET_KEY']) {
    report.push(
      `Add CLERK_SECRET_KEY to ${API_FILE}: use the stats API's key.`,
    );
  }
  return report;
}

async function readIfThere(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw error;
  }
}

/** Replaces an empty assignment of the variable, if there is one. */
function withVariable(text: string, name: string, value: string): string {
  const kept = text
    .split('\n')
    .filter((line) => !new RegExp(`^\\s*(export\\s+)?${name}\\s*=`).test(line))
    .join('\n');
  const separator = kept && !kept.endsWith('\n') ? '\n' : '';
  return `${kept}${separator}${name}=${value}\n`;
}
