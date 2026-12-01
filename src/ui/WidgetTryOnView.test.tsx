import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetTryOnView } from './WidgetTryOnView';

describe('WidgetTryOnView storefront embed', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads published product config, records tryon_open, and does not auto-start camera', async () => {
    const getUserMediaMock = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: getUserMediaMock },
    });

    const fetchMock = vi.fn().mockImplementation((url: string | URL) => {
      const target = String(url);
      if (target.includes('/api/public/products/prod-halo')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              product: {
                productId: 'prod-halo',
                name: 'Halo Diamond Solitaire',
                sku: 'HALO-18K',
                category: 'ring',
                description: 'Published ring',
                asset: {
                  id: 'asset-v2',
                  version: 2,
                  downloadUrl: '/api/assets/asset-v2/download',
                  metadata: {},
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ recorded: true }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <WidgetTryOnView
        params={{
          isWidgetEmbed: true,
          productId: 'prod-halo',
          apiUrl: 'https://api.jewelryar.example',
          embedOrigin: 'https://shop.example.com',
          widgetVersion: '1.0.0',
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: 'Halo Diamond Solitaire' }),
      ).toBeInTheDocument();
    });

    expect(getUserMediaMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('embedOrigin=https%3A%2F%2Fshop.example.com'),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.jewelryar.example/api/public/usage',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('shows graceful fallback alert when origin or product is rejected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: 'ORIGIN_NOT_ALLOWED',
            message: 'Origin https://evil.example is not listed in active storefront integrations.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    render(
      <WidgetTryOnView
        params={{
          isWidgetEmbed: true,
          productId: 'prod-halo',
          apiUrl: 'https://api.jewelryar.example',
          embedOrigin: 'https://evil.example',
          widgetVersion: '1.0.0',
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Origin https://evil.example is not listed in active storefront integrations.',
      );
    });
  });

  it('posts close message on Escape keypress when framed inside parent storefront', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'NOT_FOUND', message: 'Not found' }), {
          status: 404,
        }),
      ),
    );
    const parentPostMessage = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: parentPostMessage },
    });

    render(
      <WidgetTryOnView
        params={{
          isWidgetEmbed: true,
          productId: 'prod-missing',
          apiUrl: 'https://api.jewelryar.example',
          embedOrigin: 'https://shop.example.com',
          widgetVersion: '1.0.0',
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(parentPostMessage).toHaveBeenCalledWith(
      { type: 'jewelry-ar-widget:close' },
      'https://shop.example.com',
    );
  });
});
