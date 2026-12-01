import { describe, expect, it } from 'vitest';
import { DEFAULT_JEWELRY_CATALOG } from '../assets';
import { buildTryOnShareUrl, parseTryOnQueryParams } from './deepLink';

describe('deepLink URL parsing and building', () => {
  it('parses category, model, mode, and metal from query parameters', () => {
    const parsed = parseTryOnQueryParams(
      '?category=watch&model=classic-chronograph-01&mode=3d&metal=platinum',
      DEFAULT_JEWELRY_CATALOG,
    );

    expect(parsed.category).toBe('watch');
    expect(parsed.assetId).toBe('classic-chronograph-01');
    expect(parsed.show3DPreview).toBe(true);
    expect(parsed.inputMode).toBe('camera');
    expect(parsed.sizerOpen).toBe(false);
    expect(parsed.metalPreset).toBe('platinum');
  });

  it('resolves model-only links and ignores unknown untrusted model IDs safely', () => {
    const modelOnly = parseTryOnQueryParams(
      '?model=pearl-drop-earring-01&mode=sizer',
      DEFAULT_JEWELRY_CATALOG,
    );
    expect(modelOnly.category).toBe('earring');
    expect(modelOnly.assetId).toBe('pearl-drop-earring-01');
    expect(modelOnly.sizerOpen).toBe(true);

    const invalid = parseTryOnQueryParams(
      '?category=ring&model=javascript:alert(1)&metal=unknown',
      DEFAULT_JEWELRY_CATALOG,
    );
    expect(invalid.category).toBe('ring');
    expect(invalid.assetId).toBe('solitaire-gold-01');
    expect(invalid.metalPreset).toBeUndefined();
  });

  it('builds clean shareable URLs without fragments', () => {
    const url = buildTryOnShareUrl('https://demo.example.com/try#section', {
      category: 'bracelet',
      assetId: 'tennis-bangle-01',
      mode: 'vto',
      metalPreset: 'rose-gold',
    });

    expect(url).toBe(
      'https://demo.example.com/try?category=bracelet&model=tennis-bangle-01&mode=vto&metal=rose-gold',
    );
  });
});
