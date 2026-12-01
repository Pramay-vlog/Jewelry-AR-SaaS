// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface WidgetHandle {
  unmount: () => void;
}

interface JewelryArWidgetGlobal {
  version: string;
  mount: (config: Record<string, unknown>) => WidgetHandle | null;
  autoInit: () => void;
}

function getWidgetGlobal(): JewelryArWidgetGlobal | undefined {
  return (globalThis as { JewelryArWidget?: JewelryArWidgetGlobal }).JewelryArWidget;
}

function loadWidgetScript(): void {
  const scriptPath = path.resolve(process.cwd(), 'public/ar-widget.js');
  const source = fs.readFileSync(scriptPath, 'utf8');
  vm.runInThisContext(source, { filename: 'public/ar-widget.js' });
}

describe('public/ar-widget.js embeddable storefront loader', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '<div id="jewelry-ar-widget"></div>';
    delete (globalThis as { JewelryArWidget?: JewelryArWidgetGlobal }).JewelryArWidget;
    vi.restoreAllMocks();
  });

  it('mounts lazily without creating an iframe or requesting camera on page load', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ recorded: true })));
    vi.stubGlobal('fetch', fetchMock);

    loadWidgetScript();
    const widgetApi = getWidgetGlobal();
    expect(widgetApi?.version).toBe('1.0.0');

    const handle = widgetApi?.mount({
      container: 'jewelry-ar-widget',
      productId: 'prod-ring-01',
      mode: 'modal',
      widgetUrl: 'https://widget.jewelryar.example',
      apiUrl: 'https://api.jewelryar.example',
      buttonLabel: 'Try Ring Live',
    });

    expect(handle).not.toBeNull();
    // Lazy loading: no iframe until user clicks CTA button
    expect(document.querySelector('iframe')).toBeNull();

    const trigger = document.querySelector('#jewelry-ar-widget button');
    expect(trigger?.textContent).toBe('Try Ring Live');

    if (trigger instanceof HTMLButtonElement) {
      trigger.click();
    }

    const dialog = document.querySelector('[role="dialog"]');
    const iframe = document.querySelector('iframe');
    expect(dialog).not.toBeNull();
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('allow')).toContain('camera');

    const src = new URL(iframe?.getAttribute('src') ?? '');
    expect(src.searchParams.get('embed')).toBe('widget');
    expect(src.searchParams.get('productId')).toBe('prod-ring-01');
    expect(src.searchParams.get('apiUrl')).toBe('https://api.jewelryar.example');

    // Escape closes modal and removes iframe to release resources
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();

    // Reopen and close via iframe postMessage event
    if (trigger instanceof HTMLButtonElement) {
      trigger.click();
    }
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://widget.jewelryar.example',
        data: { type: 'jewelry-ar-widget:close' },
      }),
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    handle?.unmount();
  });

  it('supports inline storefront mode with click-to-load iframe', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')));
    loadWidgetScript();

    const handle = getWidgetGlobal()?.mount({
      container: 'jewelry-ar-widget',
      productId: 'prod-watch-02',
      mode: 'inline',
      widgetUrl: 'https://widget.jewelryar.example',
      apiUrl: 'https://api.jewelryar.example',
    });

    expect(document.querySelector('iframe')).toBeNull();
    const btn = document.querySelector('#jewelry-ar-widget button');
    expect(btn).not.toBeNull();
    if (btn instanceof HTMLButtonElement) {
      btn.click();
    }

    const iframe = document.querySelector('#jewelry-ar-widget iframe');
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('src')).toContain('productId=prod-watch-02');

    handle?.unmount();
    const container = document.querySelector('#jewelry-ar-widget');
    expect(container?.innerHTML).toBe('');
  });

  it('shows accessible fallback notice when productId is missing', () => {
    loadWidgetScript();
    getWidgetGlobal()?.mount({
      container: 'jewelry-ar-widget',
      productId: '',
    });
    const status = document.querySelector('[role="status"]');
    expect(status?.textContent).toContain('missing data-product');
  });
});
