import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchPublicProductConfig,
  type PublicProductConfig,
  type PublicUsageEventType,
  recordPublicUsageEvent,
} from '../api';
import { toPublishedJewelryAssetMetadata, type WidgetEmbedParams } from '../widget/widgetParams';
import { TryOnStage } from './TryOnStage';

interface WidgetTryOnViewProps {
  params: WidgetEmbedParams;
}

function createWidgetSessionId(): string {
  return `sess-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

export function WidgetTryOnView({ params }: WidgetTryOnViewProps) {
  const [product, setProduct] = useState<PublicProductConfig | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    params.productId ? null : 'Product identifier is missing from embed parameters.',
  );
  const [loading, setLoading] = useState<boolean>(Boolean(params.productId));
  const [sessionId] = useState<string>(createWidgetSessionId);

  const trackEvent = useCallback(
    (eventType: PublicUsageEventType) => {
      if (!params.productId) {
        return;
      }
      void recordPublicUsageEvent(params.apiUrl, {
        productId: params.productId,
        eventType,
        sessionId,
        embedOrigin: params.embedOrigin,
      }).catch(() => {
        // Usage telemetry must never block try-on interaction
      });
    },
    [params.apiUrl, params.embedOrigin, params.productId, sessionId],
  );

  useEffect(() => {
    const productId = params.productId;
    if (!productId) {
      return;
    }

    let cancelled = false;
    void fetchPublicProductConfig(params.apiUrl, productId, params.embedOrigin)
      .then((loaded) => {
        if (cancelled) {
          return;
        }
        setProduct(loaded);
        setLoading(false);
        void recordPublicUsageEvent(params.apiUrl, {
          productId: loaded.productId,
          eventType: 'tryon_open',
          sessionId,
          embedOrigin: params.embedOrigin,
        }).catch(() => {});
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Unable to load storefront try-on asset.';
        setErrorMessage(message);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [params.apiUrl, params.embedOrigin, params.productId, sessionId]);

  const publishedAsset = useMemo(() => {
    if (!product) {
      return undefined;
    }
    return toPublishedJewelryAssetMetadata(product, params.apiUrl, params.embedOrigin);
  }, [params.apiUrl, params.embedOrigin, product]);

  const notifyParentClose = useCallback(() => {
    if (window.parent !== window) {
      try {
        const targetOrigin = params.embedOrigin || '*';
        window.parent.postMessage({ type: 'jewelry-ar-widget:close' }, targetOrigin);
      } catch {
        window.parent.postMessage({ type: 'jewelry-ar-widget:close' }, '*');
      }
    }
  }, [params.embedOrigin]);

  useEffect(() => {
    if (window.parent === window) {
      return;
    }
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        notifyParentClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [notifyParentClose]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
          <span className="brand-kicker">
            Storefront Widget {params.widgetVersion ? `v${params.widgetVersion}` : ''} · On-Device
            AR
          </span>
          <h1 className="brand-title">{product?.name ?? 'Virtual Try-On'}</h1>
        </div>
        <div className="action-row">
          <span className="privacy-pill">
            <span className="privacy-dot" aria-hidden="true" />
            <span>Zero video upload</span>
          </span>
          {window.parent !== window && (
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={notifyParentClose}
            >
              Close
            </button>
          )}
        </div>
      </header>

      <main className="main-content">
        {loading && (
          <section className="stage-card" aria-live="polite">
            <div className="stage-overlay">
              <h2>Loading Virtual Try-On</h2>
              <p>Fetching approved 3D jewelry asset for your storefront session...</p>
              <progress aria-label="Loading storefront asset" />
            </div>
          </section>
        )}

        {!loading && errorMessage && (
          <section className="stage-card" role="alert">
            <div className="stage-error-bar">
              <div className="stage-error-copy">
                <strong>Try-On Unavailable</strong>
                <span>{errorMessage}</span>
              </div>
            </div>
          </section>
        )}

        {!loading && !errorMessage && publishedAsset && (
          <TryOnStage publishedAsset={publishedAsset} onUsageEvent={trackEvent} />
        )}
      </main>
    </div>
  );
}
