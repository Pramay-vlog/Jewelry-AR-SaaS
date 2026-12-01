import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RING_CATALOG, loadRingCatalog } from './catalog';

describe('loadRingCatalog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads approved manifests from catalog.json and filters out draft or invalid items', async () => {
    const validMeta = DEFAULT_RING_CATALOG[0];
    const draftMeta = { ...DEFAULT_RING_CATALOG[1], status: 'draft' };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () =>
          Promise.resolve({
            manifests: ['/a.meta.json', '/b.meta.json', '/invalid.meta.json'],
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => Promise.resolve(validMeta),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => Promise.resolve(draftMeta),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => Promise.resolve({ assetId: '' }),
      });

    vi.stubGlobal('fetch', fetchMock);

    const loaded = await loadRingCatalog('/assets/rings/catalog.json');
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.assetId).toBe(validMeta?.assetId);
  });

  it('falls back to DEFAULT_RING_CATALOG when no approved manifests load', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => Promise.resolve({ manifests: [] }),
    });

    vi.stubGlobal('fetch', fetchMock);

    const loaded = await loadRingCatalog();
    expect(loaded).toHaveLength(DEFAULT_RING_CATALOG.length);
  });
});
