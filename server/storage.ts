import fs from 'node:fs/promises';
import path from 'node:path';

export interface ObjectStorageAdapter {
  putObject: (storageKey: string, data: Uint8Array) => Promise<void>;
  getObject: (storageKey: string) => Promise<Uint8Array | null>;
  deleteObject: (storageKey: string) => Promise<void>;
}

export function createMemoryObjectStorage(): ObjectStorageAdapter {
  const objects = new Map<string, Uint8Array>();

  return {
    putObject(storageKey: string, data: Uint8Array): Promise<void> {
      objects.set(storageKey, new Uint8Array(data));
      return Promise.resolve();
    },
    getObject(storageKey: string): Promise<Uint8Array | null> {
      const hit = objects.get(storageKey);
      return Promise.resolve(hit ? new Uint8Array(hit) : null);
    },
    deleteObject(storageKey: string): Promise<void> {
      objects.delete(storageKey);
      return Promise.resolve();
    },
  };
}

export function createLocalDiskObjectStorage(rootDir: string): ObjectStorageAdapter {
  const resolvedRoot = path.resolve(rootDir);

  const resolveSafeTarget = (storageKey: string): string => {
    const normalized = storageKey.replace(/\\/g, '/').replace(/^\/+/, '');
    const target = path.resolve(resolvedRoot, normalized);
    if (!target.startsWith(resolvedRoot + path.sep) && target !== resolvedRoot) {
      throw new Error('Invalid object storage key (path traversal rejected).');
    }
    return target;
  };

  return {
    async putObject(storageKey: string, data: Uint8Array): Promise<void> {
      const target = resolveSafeTarget(storageKey);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, data);
    },
    async getObject(storageKey: string): Promise<Uint8Array | null> {
      const target = resolveSafeTarget(storageKey);
      try {
        const buf = await fs.readFile(target);
        return new Uint8Array(buf);
      } catch {
        return null;
      }
    },
    async deleteObject(storageKey: string): Promise<void> {
      const target = resolveSafeTarget(storageKey);
      await fs.rm(target, { force: true });
    },
  };
}
