// The default import is the module itself, so that spies on it reach the API
import fs from 'node:fs/promises';

/** A failure as the disk reports it. */
export const diskError = (code: string) =>
  Object.assign(new Error(`${code}: a message with a path`), { code });

/**
 * Notes, in order, each sync (once it is done) and each rename, with paths
 * within `folder`. A sync of a path that ends with `failing` fails.
 */
export function watchDisk(folder: string, failing?: string) {
  const events: string[] = [];
  const note = (what: string, path: unknown) =>
    events.push(`${what} ${String(path).slice(folder.length + 1) || '.'}`);

  const open = fs.open.bind(fs);
  jest.spyOn(fs, 'open').mockImplementation(async (path, ...rest) => {
    const handle = await open(path, ...rest);
    const sync = handle.sync.bind(handle);
    handle.sync = async () => {
      if (failing && String(path).endsWith(failing)) throw diskError('EIO');
      await sync();
      note('sync', path);
    };
    return handle;
  });
  const rename = fs.rename.bind(fs);
  jest.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
    note('rename', from);
    await rename(from, to);
  });
  return events;
}
